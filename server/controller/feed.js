import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { getEffectivePlanId } from "../config/plans.js";
import User from "../models/auth.js";
import { FeedImage } from "../models/feedImage.js";
import {
  FeedBookmark,
  FeedComment,
  FeedLike,
  FeedPost,
  Follow,
  Notification,
  Report,
} from "../models/feed.js";
import { moderatorRemovePost } from "./admin.js";
import { notify } from "../services/notify.js";
import { hasPrivilege, RESTRICTED_DAILY_COMMENTS } from "../services/reputation.js";

const { ObjectId } = mongoose.Types;
const isId = (v) => ObjectId.isValid(String(v || "")) && /^[a-f\d]{24}$/i.test(String(v));

export const UPLOAD_DIR = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "uploads",
  "feed"
);

const POST_TYPES = ["update", "snippet", "showcase", "achievement"];
const MAX_IMAGES = 4;
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

/* ----------------------------- helpers ----------------------------- */

const clampLimit = (v) => Math.min(Math.max(parseInt(v, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);

const encodeCursor = (doc, field = "createdAt") =>
  Buffer.from(`${new Date(doc[field]).getTime()}_${doc._id}`).toString("base64url");

function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const [ms, id] = Buffer.from(String(cursor), "base64url").toString().split("_");
    if (!isId(id) || !Number.isFinite(Number(ms))) return null;
    return { date: new Date(Number(ms)), id: new ObjectId(id) };
  } catch {
    return null;
  }
}

/** Keyset condition for "older than the cursor" in (createdAt desc, _id desc) order. */
const olderThan = (c, field = "createdAt") =>
  c
    ? {
        $or: [
          { [field]: { $lt: c.date } },
          { [field]: c.date, _id: { $lt: c.id } },
        ],
      }
    : {};

const newerThan = (c) =>
  c
    ? { $or: [{ createdAt: { $gt: c.date } }, { createdAt: c.date, _id: { $gt: c.id } }] }
    : {};

export const handleOf = (name = "") => String(name).replace(/\s+/g, "");

export function extractHashtags(text = "") {
  const tags = new Set();
  for (const m of String(text).matchAll(/(^|[^\p{L}\p{N}_&])#([\p{L}\p{N}_]{1,50})/gu)) {
    tags.add(m[2].toLowerCase());
    if (tags.size >= 20) break;
  }
  return [...tags];
}

/**
 * Mentions are chosen in the composer (which sends user ids) and written into
 * the text as @NameWithoutSpaces. Keep only ids whose handle is really in the text.
 */
async function resolveMentions(text, ids) {
  const wanted = [...new Set((Array.isArray(ids) ? ids : []).filter(isId).map(String))].slice(0, 20);
  if (!wanted.length) return [];
  const users = await User.find({ _id: { $in: wanted } }).select("name").lean();
  const lower = String(text).toLowerCase();
  return users
    .map((u) => ({ userId: u._id, handle: handleOf(u.name) }))
    .filter((m) => m.handle && lower.includes(`@${m.handle.toLowerCase()}`));
}

const IMAGE_SIGNATURES = [
  { ext: "png", mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: "jpg", mime: "image/jpeg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", mime: "image/gif", test: (b) => b.subarray(0, 4).toString("ascii") === "GIF8" },
  { ext: "webp", mime: "image/webp", test: (b) => b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP" },
];

class InputError extends Error {}

/** Decode base64 data-URL images, verify their real type by magic bytes, and store them. */
async function saveImages(dataUrls) {
  if (!Array.isArray(dataUrls) || !dataUrls.length) return [];
  if (dataUrls.length > MAX_IMAGES) throw new InputError(`You can attach up to ${MAX_IMAGES} images.`);
  const decoded = dataUrls.map((d) => {
    const m = /^data:image\/[a-z+]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(d));
    if (!m) throw new InputError("Images must be PNG, JPEG, GIF or WebP.");
    const buf = Buffer.from(m[1], "base64");
    if (buf.length > MAX_IMAGE_BYTES) throw new InputError("Each image must be 3 MB or smaller.");
    const sig = IMAGE_SIGNATURES.find((s) => s.test(buf));
    if (!sig) throw new InputError("Images must be PNG, JPEG, GIF or WebP.");
    return { buf, ext: sig.ext, mime: sig.mime };
  });
  // Stored in MongoDB (not on disk) so images survive server restarts and redeploys.
  const docs = decoded.map(({ buf, ext, mime }) => ({
    name: `${crypto.randomBytes(16).toString("hex")}.${ext}`,
    mime,
    data: buf,
  }));
  await FeedImage.insertMany(docs);
  return docs.map((d) => `/uploads/feed/${d.name}`);
}

async function deleteImages(urls = []) {
  for (const u of urls) {
    const name = path.basename(String(u));
    if (IMAGE_NAME_RE.test(name)) {
      await FeedImage.deleteOne({ name }).catch(() => {});
      // Images uploaded before the move to MongoDB live on disk.
      await fs.unlink(path.join(UPLOAD_DIR, name)).catch(() => {});
    }
  }
}

const IMAGE_NAME_RE = /^[a-f\d]{32}\.(png|jpg|gif|webp)$/;

/** GET /uploads/feed/:name — serve a feed image stored in MongoDB. */
export const serveFeedImage = async (req, res) => {
  const name = String(req.params.name || "");
  if (!IMAGE_NAME_RE.test(name)) return res.status(404).end();
  try {
    const img = await FeedImage.findOne({ name }).lean();
    if (!img) return res.status(404).end();
    res.setHeader("Content-Type", img.mime);
    res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'");
    res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    return res.send(Buffer.from(img.data.buffer ?? img.data));
  } catch (error) {
    console.error("serveFeedImage error:", error);
    return res.status(500).end();
  }
};

function cleanCode(code) {
  const snippet = String(code?.snippet || "").replace(/\s+$/, "");
  if (!snippet) return { language: "", snippet: "" };
  if (snippet.length > 10000) throw new InputError("Code snippets are limited to 10,000 characters.");
  return {
    language: String(code?.language || "").toLowerCase().replace(/[^a-z0-9+#.-]/g, "").slice(0, 20),
    snippet,
  };
}

const authorFields = "name reputation subscription followersCount";

const shapeAuthor = (u) =>
  u
    ? {
        _id: u._id,
        name: u.name,
        handle: handleOf(u.name),
        reputation: u.reputation || 0,
        plan: getEffectivePlanId(u),
      }
    : { _id: null, name: "Deleted user", handle: "", reputation: 0, plan: "free" };

/** Attach author info and the viewer's like/bookmark state in three batched queries. */
async function shapePosts(posts, viewer, isAdmin) {
  if (!posts.length) return [];
  const ids = posts.map((p) => p._id);
  const authorIds = [...new Set(posts.map((p) => String(p.authorId)))];
  const viewerId = viewer?._id;
  const [authors, likes, bookmarks, following] = await Promise.all([
    User.find({ _id: { $in: authorIds } }).select(authorFields).lean(),
    viewerId ? FeedLike.find({ userId: viewerId, postId: { $in: ids } }).select("postId").lean() : [],
    viewerId ? FeedBookmark.find({ userId: viewerId, postId: { $in: ids } }).select("postId").lean() : [],
    viewerId
      ? Follow.find({ followerId: viewerId, followingId: { $in: authorIds } }).select("followingId").lean()
      : [],
  ]);
  const authorMap = new Map(authors.map((a) => [String(a._id), a]));
  const liked = new Set(likes.map((l) => String(l.postId)));
  const saved = new Set(bookmarks.map((b) => String(b.postId)));
  const followed = new Set(following.map((f) => String(f.followingId)));
  const canEditAny = viewer ? hasPrivilege(viewer, "edit_community_posts") : false;

  return posts.map((p) => {
    const own = viewerId && String(p.authorId) === String(viewerId);
    return {
      _id: p._id,
      type: p.type,
      content: p.content,
      images: p.images,
      code: p.code?.snippet ? p.code : null,
      hashtags: p.hashtags,
      mentions: p.mentions,
      likeCount: p.likeCount,
      commentCount: p.commentCount,
      shareCount: p.shareCount,
      createdAt: p.createdAt,
      editedAt: p.editedAt,
      author: shapeAuthor(authorMap.get(String(p.authorId))),
      likedByMe: liked.has(String(p._id)),
      bookmarkedByMe: saved.has(String(p._id)),
      followingAuthor: followed.has(String(p.authorId)),
      isOwn: Boolean(own),
      canEdit: Boolean(own || canEditAny),
      canDelete: Boolean(own || isAdmin),
      ...(typeof p.score === "number" ? { score: Math.round(p.score * 1000) / 1000 } : {}),
    };
  });
}

async function shapeComments(comments) {
  const authorIds = [...new Set(comments.map((c) => String(c.authorId)))];
  const authors = await User.find({ _id: { $in: authorIds } }).select(authorFields).lean();
  const map = new Map(authors.map((a) => [String(a._id), a]));
  return comments.map((c) => ({
    _id: c._id,
    postId: c.postId,
    parentId: c.parentId,
    body: c.body,
    mentions: c.mentions,
    replyCount: c.replyCount,
    createdAt: c.createdAt,
    editedAt: c.editedAt,
    author: shapeAuthor(map.get(String(c.authorId))),
  }));
}

const loadLivePost = (id) =>
  isId(id) ? FeedPost.findOne({ _id: id, deletedAt: null }) : Promise.resolve(null);

const fail = (res, err, label) => {
  if (err instanceof InputError) return res.status(400).json({ message: err.message });
  console.error(`${label} error:`, err);
  return res.status(500).json({ message: `Failed to ${label}` });
};

/* ------------------------------ feed ------------------------------- */

/**
 * GET /feed?mode=latest|following|trending|bookmarks|user&tag=&userId=&cursor=&page=&limit=
 * Keyset pagination (cursor) for chronological modes; page numbers for trending,
 * whose order changes as engagement changes.
 */
export const getFeed = async (req, res) => {
  try {
    const mode = String(req.query.mode || "latest");
    const limit = clampLimit(req.query.limit);
    const tag = String(req.query.tag || "").replace(/^#/, "").toLowerCase().trim();
    const viewer = req.user || null;

    if (["following", "bookmarks"].includes(mode) && !viewer) {
      return res.status(401).json({ message: "Log in to see this feed", code: "AUTH_REQUIRED" });
    }

    if (mode === "trending") {
      const page = Math.max(parseInt(req.query.page, 10) || 0, 0);
      const windowDays = Number(process.env.TRENDING_WINDOW_DAYS || 7);
      const match = {
        deletedAt: null,
        createdAt: { $gte: new Date(Date.now() - windowDays * 86400000) },
        ...(tag ? { hashtags: tag } : {}),
      };
      // Engagement score with time decay (Hacker-News style gravity).
      const rows = await FeedPost.aggregate([
        { $match: match },
        {
          $addFields: {
            score: {
              $divide: [
                {
                  $add: [
                    "$likeCount",
                    { $multiply: ["$commentCount", 2] },
                    { $multiply: ["$shareCount", 3] },
                    1,
                  ],
                },
                {
                  $pow: [
                    { $add: [{ $divide: [{ $subtract: ["$$NOW", "$createdAt"] }, 3600000] }, 2] },
                    1.5,
                  ],
                },
              ],
            },
          },
        },
        { $sort: { score: -1, _id: -1 } },
        { $skip: page * limit },
        { $limit: limit + 1 },
      ]);
      const hasMore = rows.length > limit;
      const posts = await shapePosts(rows.slice(0, limit), viewer, req.isAdmin);
      return res.status(200).json({ posts, nextPage: hasMore ? page + 1 : null, hasMore });
    }

    const cursor = decodeCursor(req.query.cursor);

    if (mode === "bookmarks") {
      const marks = await FeedBookmark.find({ userId: viewer._id, ...olderThan(cursor) })
        .sort({ createdAt: -1, _id: -1 })
        .limit(limit + 1)
        .lean();
      const hasMore = marks.length > limit;
      const page = marks.slice(0, limit);
      const postDocs = await FeedPost.find({
        _id: { $in: page.map((m) => m.postId) },
        deletedAt: null,
      }).lean();
      const byId = new Map(postDocs.map((p) => [String(p._id), p]));
      const ordered = page.map((m) => byId.get(String(m.postId))).filter(Boolean);
      return res.status(200).json({
        posts: await shapePosts(ordered, viewer, req.isAdmin),
        nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
        hasMore,
      });
    }

    const filter = { deletedAt: null };
    if (tag) filter.hashtags = tag;
    if (mode === "following") {
      const ids = await Follow.find({ followerId: viewer._id }).distinct("followingId");
      filter.authorId = { $in: [...ids, viewer._id] };
    } else if (mode === "user") {
      if (!isId(req.query.userId)) return res.status(400).json({ message: "userId is required" });
      filter.authorId = new ObjectId(String(req.query.userId));
    }

    const rows = await FeedPost.find({ ...filter, ...olderThan(cursor) })
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .lean();
    const hasMore = rows.length > limit;
    const pageRows = rows.slice(0, limit);
    return res.status(200).json({
      posts: await shapePosts(pageRows, viewer, req.isAdmin),
      nextCursor: hasMore ? encodeCursor(pageRows[pageRows.length - 1]) : null,
      hasMore,
    });
  } catch (err) {
    return fail(res, err, "load feed");
  }
};

export const getTrendingHashtags = async (req, res) => {
  try {
    const since = new Date(Date.now() - 7 * 86400000);
    const tags = await FeedPost.aggregate([
      { $match: { deletedAt: null, createdAt: { $gte: since }, "hashtags.0": { $exists: true } } },
      { $unwind: "$hashtags" },
      {
        $group: {
          _id: "$hashtags",
          posts: { $sum: 1 },
          engagement: { $sum: { $add: ["$likeCount", "$commentCount", "$shareCount"] } },
        },
      },
      { $sort: { posts: -1, engagement: -1 } },
      { $limit: 10 },
    ]);
    return res.status(200).json({
      hashtags: tags.map((t) => ({ tag: t._id, posts: t.posts, engagement: t.engagement })),
    });
  } catch (err) {
    return fail(res, err, "load hashtags");
  }
};

export const getPost = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const [shaped] = await shapePosts([post.toObject()], req.user, req.isAdmin);
    return res.status(200).json({ post: shaped });
  } catch (err) {
    return fail(res, err, "load post");
  }
};

/* ---------------------------- authoring ---------------------------- */

export const createPost = async (req, res) => {
  let savedImages = [];
  try {
    const { type = "update", content = "", code, images, mentions } = req.body || {};
    if (!POST_TYPES.includes(type)) return res.status(400).json({ message: "Unknown post type" });
    const text = String(content).trim();
    if (text.length > 5000) return res.status(400).json({ message: "Posts are limited to 5,000 characters", code: "POST_TOO_LONG" });
    const cleanedCode = cleanCode(code);
    if (!text && !cleanedCode.snippet && !(Array.isArray(images) && images.length)) {
      return res.status(400).json({ message: "Write something, add an image, or include a code snippet", code: "POST_EMPTY" });
    }

    savedImages = await saveImages(images);
    const resolved = await resolveMentions(text, mentions);
    const post = await FeedPost.create({
      authorId: req.user._id,
      type,
      content: text,
      images: savedImages,
      code: cleanedCode,
      hashtags: extractHashtags(text),
      mentions: resolved,
    });

    for (const m of resolved) {
      notify({ recipientId: m.userId, actor: req.user, type: "mention", postId: post._id, preview: text });
    }
    const [shaped] = await shapePosts([post.toObject()], req.user, req.isAdmin);
    return res.status(201).json({ post: shaped });
  } catch (err) {
    await deleteImages(savedImages);
    return fail(res, err, "create post");
  }
};

/** Authors edit their own posts; users with 100+ reputation may edit anyone's. */
export const updatePost = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const own = String(post.authorId) === String(req.user._id);
    if (!own && !hasPrivilege(req.user, "edit_community_posts")) {
      return res.status(403).json({
        message: "You need 100 reputation to edit other members' posts",
        code: "PRIVILEGE_REQUIRED",
        required: 100,
        have: req.user.reputation || 0,
      });
    }
    const { content, code, type, mentions, removeImages } = req.body || {};
    if (content !== undefined) {
      const text = String(content).trim();
      if (text.length > 5000) return res.status(400).json({ message: "Posts are limited to 5,000 characters", code: "POST_TOO_LONG" });
      const before = new Set(post.mentions.map((m) => String(m.userId)));
      post.content = text;
      post.hashtags = extractHashtags(text);
      post.mentions = await resolveMentions(
        text,
        [...(Array.isArray(mentions) ? mentions : []), ...before]
      );
      for (const m of post.mentions) {
        if (!before.has(String(m.userId))) {
          notify({ recipientId: m.userId, actor: req.user, type: "mention", postId: post._id, preview: text });
        }
      }
    }
    if (code !== undefined) post.code = cleanCode(code);
    if (type !== undefined) {
      if (!POST_TYPES.includes(type)) return res.status(400).json({ message: "Unknown post type" });
      post.type = type;
    }
    if (Array.isArray(removeImages) && removeImages.length) {
      const drop = new Set(removeImages.map(String));
      await deleteImages(post.images.filter((u) => drop.has(u)));
      post.images = post.images.filter((u) => !drop.has(u));
    }
    if (!post.content && !post.code?.snippet && !post.images.length) {
      return res.status(400).json({ message: "A post cannot be empty", code: "POST_EMPTY" });
    }
    post.editedAt = new Date();
    post.editedBy = req.user._id;
    await post.save();
    const [shaped] = await shapePosts([post.toObject()], req.user, req.isAdmin);
    return res.status(200).json({ post: shaped });
  } catch (err) {
    return fail(res, err, "update post");
  }
};

export const deletePost = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const own = String(post.authorId) === String(req.user._id);
    if (!own && !req.isAdmin) {
      return res.status(403).json({ message: "You can only delete your own posts", code: "FORBIDDEN" });
    }
    if (!own) {
      // An admin deleting someone else's post is a guideline removal.
      const penalty = await moderatorRemovePost(post, req.body?.reason, req.user);
      return res.status(200).json({ message: "Post removed and author penalised", code: "POST_REMOVED", ...penalty });
    }
    post.deletedAt = new Date();
    await post.save();
    await deleteImages(post.images);
    return res.status(200).json({ message: "Post deleted", code: "POST_DELETED" });
  } catch (err) {
    return fail(res, err, "delete post");
  }
};

/* --------------------------- interactions -------------------------- */

export const toggleLike = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const removed = await FeedLike.findOneAndDelete({ postId: post._id, userId: req.user._id });
    let liked;
    if (removed) {
      liked = false;
      await FeedPost.updateOne({ _id: post._id, likeCount: { $gt: 0 } }, { $inc: { likeCount: -1 } });
    } else {
      try {
        await FeedLike.create({ postId: post._id, userId: req.user._id });
        await FeedPost.updateOne({ _id: post._id }, { $inc: { likeCount: 1 } });
        // Liking, unliking and liking again notifies the author only once.
        const alreadyTold = await Notification.exists({
          recipientId: post.authorId,
          actorId: req.user._id,
          type: "like",
          postId: post._id,
        });
        if (!alreadyTold) {
          notify({ recipientId: post.authorId, actor: req.user, type: "like", postId: post._id, preview: post.content });
        }
      } catch (e) {
        if (e.code !== 11000) throw e; // double-click race: already liked
      }
      liked = true;
    }
    const fresh = await FeedPost.findById(post._id).select("likeCount");
    return res.status(200).json({ liked, likeCount: fresh.likeCount });
  } catch (err) {
    return fail(res, err, "update like");
  }
};

export const toggleBookmark = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const removed = await FeedBookmark.findOneAndDelete({ postId: post._id, userId: req.user._id });
    if (removed) return res.status(200).json({ bookmarked: false });
    try {
      await FeedBookmark.create({ postId: post._id, userId: req.user._id });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
    return res.status(200).json({ bookmarked: true });
  } catch (err) {
    return fail(res, err, "update bookmark");
  }
};

/**
 * Record a share. Anyone may share the link, but only a signed-in member's
 * first share of a post counts towards trending, so the count can't be pumped.
 */
export const sharePost = async (req, res) => {
  try {
    if (!isId(req.params.id)) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const live = { _id: req.params.id, deletedAt: null };
    let post = null;
    if (req.user) {
      post = await FeedPost.findOneAndUpdate(
        { ...live, sharedBy: { $ne: req.user._id } },
        { $inc: { shareCount: 1 }, $addToSet: { sharedBy: req.user._id } },
        { new: true }
      );
    }
    if (!post) post = await FeedPost.findOne(live);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    return res.status(200).json({ shareCount: post.shareCount, path: `/feed/${post._id}` });
  } catch (err) {
    return fail(res, err, "share post");
  }
};

export const reportPost = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    if (String(post.authorId) === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot report your own post", code: "REPORT_OWN" });
    }
    const { reason, details = "" } = req.body || {};
    const allowed = ["spam", "harassment", "hate", "nsfw", "misinformation", "other"];
    if (!allowed.includes(reason)) return res.status(400).json({ message: "Choose a reason", code: "FIELDS_REQUIRED" });
    try {
      await Report.create({
        postId: post._id,
        postAuthorId: post.authorId,
        reporterId: req.user._id,
        reason,
        details: String(details).slice(0, 1000),
      });
    } catch (e) {
      if (e.code === 11000) return res.status(409).json({ message: "You already reported this post", code: "ALREADY_REPORTED" });
      throw e;
    }
    return res.status(201).json({ message: "Thanks. Moderators will review this post." });
  } catch (err) {
    return fail(res, err, "report post");
  }
};

/* ----------------------------- comments ---------------------------- */

export const getComments = async (req, res) => {
  try {
    if (!isId(req.params.id) || !(await FeedPost.exists({ _id: req.params.id, deletedAt: null }))) {
      return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    }
    const limit = clampLimit(req.query.limit || 20);
    const cursor = decodeCursor(req.query.cursor);
    const parentId = isId(req.query.parentId) ? new ObjectId(String(req.query.parentId)) : null;
    const rows = await FeedComment.find({
      postId: req.params.id,
      parentId,
      deletedAt: null,
      ...newerThan(cursor),
    })
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .lean();
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    return res.status(200).json({
      comments: await shapeComments(page),
      nextCursor: hasMore ? encodeCursor(page[page.length - 1]) : null,
      hasMore,
    });
  } catch (err) {
    return fail(res, err, "load comments");
  }
};

export const addComment = async (req, res) => {
  try {
    const post = await loadLivePost(req.params.id);
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const body = String(req.body?.body || "").trim();
    if (!body) return res.status(400).json({ message: "Comment cannot be empty", code: "COMMENT_INVALID" });
    if (body.length > 2000) return res.status(400).json({ message: "Comments are limited to 2,000 characters", code: "COMMENT_INVALID" });

    // Below 50 reputation, commenting is rate-limited.
    if (!hasPrivilege(req.user, "comment_unrestricted")) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const today = await FeedComment.countDocuments({
        authorId: req.user._id,
        createdAt: { $gte: startOfDay },
      });
      if (today >= RESTRICTED_DAILY_COMMENTS) {
        return res.status(403).json({
          message: `Members under 50 reputation can post ${RESTRICTED_DAILY_COMMENTS} comments a day. Earn 50 reputation to comment without restrictions.`,
          code: "COMMENT_LIMIT",
          limit: RESTRICTED_DAILY_COMMENTS,
        });
      }
    }

    let parent = null;
    if (req.body?.parentId) {
      parent = isId(req.body.parentId)
        ? await FeedComment.findOne({ _id: req.body.parentId, postId: post._id, deletedAt: null })
        : null;
      if (!parent) return res.status(404).json({ message: "The comment you replied to was removed", code: "NOT_FOUND" });
      // Replies are one level deep: replying to a reply attaches to its thread.
      if (parent.parentId) parent = await FeedComment.findById(parent.parentId);
    }

    const mentions = await resolveMentions(body, req.body?.mentions);
    const comment = await FeedComment.create({
      postId: post._id,
      parentId: parent?._id || null,
      authorId: req.user._id,
      body,
      mentions,
    });
    await FeedPost.updateOne({ _id: post._id }, { $inc: { commentCount: 1 } });
    if (parent) await FeedComment.updateOne({ _id: parent._id }, { $inc: { replyCount: 1 } });

    const notified = new Set();
    const send = (recipientId, type) => {
      const key = String(recipientId);
      if (notified.has(key)) return;
      notified.add(key);
      notify({ recipientId, actor: req.user, type, postId: post._id, commentId: comment._id, preview: body });
    };
    if (parent) send(parent.authorId, "reply");
    send(post.authorId, "comment");
    for (const m of mentions) send(m.userId, "mention");

    const [shaped] = await shapeComments([comment.toObject()]);
    return res.status(201).json({ comment: shaped });
  } catch (err) {
    return fail(res, err, "add comment");
  }
};

export const updateComment = async (req, res) => {
  try {
    const comment = isId(req.params.commentId)
      ? await FeedComment.findOne({ _id: req.params.commentId, deletedAt: null })
      : null;
    if (!comment) return res.status(404).json({ message: "Comment not found", code: "NOT_FOUND" });
    if (String(comment.authorId) !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only edit your own comments", code: "FORBIDDEN" });
    }
    const body = String(req.body?.body || "").trim();
    if (!body || body.length > 2000) return res.status(400).json({ message: "Comment must be 1 to 2,000 characters", code: "COMMENT_INVALID" });
    comment.body = body;
    comment.mentions = await resolveMentions(body, [
      ...(req.body?.mentions || []),
      ...comment.mentions.map((m) => String(m.userId)),
    ]);
    comment.editedAt = new Date();
    await comment.save();
    const [shaped] = await shapeComments([comment.toObject()]);
    return res.status(200).json({ comment: shaped });
  } catch (err) {
    return fail(res, err, "update comment");
  }
};

/** Comment authors, the post's author, and admins may delete a comment. */
export const deleteComment = async (req, res) => {
  try {
    const comment = isId(req.params.commentId)
      ? await FeedComment.findOne({ _id: req.params.commentId, deletedAt: null })
      : null;
    if (!comment) return res.status(404).json({ message: "Comment not found", code: "NOT_FOUND" });
    const post = await FeedPost.findById(comment.postId).select("authorId");
    const allowed =
      String(comment.authorId) === String(req.user._id) ||
      String(post?.authorId) === String(req.user._id) ||
      req.isAdmin;
    if (!allowed) return res.status(403).json({ message: "You cannot delete this comment", code: "FORBIDDEN" });

    comment.deletedAt = new Date();
    await comment.save();
    // A deleted thread hides its replies too.
    const hidden = comment.parentId
      ? 1
      : 1 + (await FeedComment.countDocuments({ parentId: comment._id, deletedAt: null }));
    if (comment.parentId) {
      await FeedComment.updateOne(
        { _id: comment.parentId, replyCount: { $gt: 0 } },
        { $inc: { replyCount: -1 } }
      );
    }
    await FeedPost.updateOne({ _id: comment.postId }, { $inc: { commentCount: -hidden } });
    await FeedPost.updateOne({ _id: comment.postId, commentCount: { $lt: 0 } }, { $set: { commentCount: 0 } });
    return res.status(200).json({ message: "Comment deleted", removedCount: hidden });
  } catch (err) {
    return fail(res, err, "delete comment");
  }
};

/* ------------------------------ people ----------------------------- */

export const toggleFollow = async (req, res) => {
  try {
    const targetId = req.params.userId;
    if (!isId(targetId)) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    if (String(targetId) === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot follow yourself", code: "FOLLOW_SELF" });
    }
    if (!(await User.exists({ _id: targetId }))) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });

    const removed = await Follow.findOneAndDelete({ followerId: req.user._id, followingId: targetId });
    if (removed) {
      await User.updateOne({ _id: targetId, followersCount: { $gt: 0 } }, { $inc: { followersCount: -1 } });
      await User.updateOne({ _id: req.user._id, followingCount: { $gt: 0 } }, { $inc: { followingCount: -1 } });
    } else {
      try {
        await Follow.create({ followerId: req.user._id, followingId: targetId });
        await User.updateOne({ _id: targetId }, { $inc: { followersCount: 1 } });
        await User.updateOne({ _id: req.user._id }, { $inc: { followingCount: 1 } });
        notify({ recipientId: targetId, actor: req.user, type: "follow" });
      } catch (e) {
        if (e.code !== 11000) throw e;
      }
    }
    const target = await User.findById(targetId).select("followersCount");
    return res.status(200).json({ following: !removed, followersCount: target.followersCount });
  } catch (err) {
    return fail(res, err, "update follow");
  }
};

/** GET /feed/users/:userId/followers|following */
export const listConnections = (direction) => async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isId(userId)) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    const page = Math.max(parseInt(req.query.page, 10) || 0, 0);
    const limit = clampLimit(req.query.limit || 20);
    const filter = direction === "followers" ? { followingId: userId } : { followerId: userId };
    const rows = await Follow.find(filter)
      .sort({ createdAt: -1 })
      .skip(page * limit)
      .limit(limit + 1)
      .lean();
    const hasMore = rows.length > limit;
    const ids = rows.slice(0, limit).map((r) => (direction === "followers" ? r.followerId : r.followingId));
    const users = await User.find({ _id: { $in: ids } }).select(authorFields).lean();
    const map = new Map(users.map((u) => [String(u._id), u]));
    return res.status(200).json({
      users: ids.map((id) => map.get(String(id))).filter(Boolean).map(shapeAuthor),
      nextPage: hasMore ? page + 1 : null,
    });
  } catch (err) {
    return fail(res, err, "load connections");
  }
};

export const getSuggestions = async (req, res) => {
  try {
    const following = await Follow.find({ followerId: req.user._id }).distinct("followingId");
    const users = await User.find({ _id: { $nin: [...following, req.user._id] } })
      .sort({ followersCount: -1, reputation: -1 })
      .limit(5)
      .select(authorFields)
      .lean();
    return res.status(200).json({ users: users.map(shapeAuthor) });
  } catch (err) {
    return fail(res, err, "load suggestions");
  }
};

/** Autocomplete for @mentions. */
export const searchUsers = async (req, res) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 50);
    if (!q) return res.status(200).json({ users: [] });
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const users = await User.find({ name: { $regex: safe, $options: "i" } })
      .limit(8)
      .select(authorFields)
      .lean();
    return res.status(200).json({ users: users.map(shapeAuthor) });
  } catch (err) {
    return fail(res, err, "search users");
  }
};
