import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const mentionSchema = new mongoose.Schema(
  {
    userId: { type: ObjectId, ref: "user", required: true },
    handle: { type: String, required: true },
  },
  { _id: false }
);

/**
 * Community feed post. Engagement counts are denormalised so feed pages never
 * have to count likes/comments per post; the per-user rows live in their own
 * collections (FeedLike, FeedBookmark, FeedComment).
 */
const feedPostSchema = new mongoose.Schema({
  authorId: { type: ObjectId, ref: "user", required: true },
  type: {
    type: String,
    enum: ["update", "snippet", "showcase", "achievement"],
    default: "update",
  },
  content: { type: String, default: "", maxlength: 5000 },
  images: { type: [String], default: [] },
  code: {
    language: { type: String, default: "" },
    snippet: { type: String, default: "", maxlength: 10000 },
  },
  hashtags: { type: [String], default: [] },
  mentions: { type: [mentionSchema], default: [] },
  likeCount: { type: Number, default: 0 },
  commentCount: { type: Number, default: 0 },
  shareCount: { type: Number, default: 0 },
  // Members whose share was counted, so one person can't inflate the count.
  sharedBy: { type: [ObjectId], default: [], select: false },
  createdAt: { type: Date, default: Date.now },
  editedAt: { type: Date, default: null },
  editedBy: { type: ObjectId, ref: "user", default: null },
  deletedAt: { type: Date, default: null },
  removedByAdmin: { type: Boolean, default: false },
  removalReason: { type: String, default: "" },
});
feedPostSchema.index({ deletedAt: 1, createdAt: -1, _id: -1 });
feedPostSchema.index({ authorId: 1, createdAt: -1, _id: -1 });
feedPostSchema.index({ hashtags: 1, createdAt: -1, _id: -1 });

const feedCommentSchema = new mongoose.Schema({
  postId: { type: ObjectId, ref: "feedPost", required: true },
  // Null for top-level comments; set to the top-level comment for replies.
  parentId: { type: ObjectId, ref: "feedComment", default: null },
  authorId: { type: ObjectId, ref: "user", required: true },
  body: { type: String, required: true, maxlength: 2000 },
  mentions: { type: [mentionSchema], default: [] },
  replyCount: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
  editedAt: { type: Date, default: null },
  deletedAt: { type: Date, default: null },
});
feedCommentSchema.index({ postId: 1, parentId: 1, createdAt: 1, _id: 1 });
feedCommentSchema.index({ authorId: 1, createdAt: -1 });

const feedLikeSchema = new mongoose.Schema({
  postId: { type: ObjectId, ref: "feedPost", required: true },
  userId: { type: ObjectId, ref: "user", required: true },
  createdAt: { type: Date, default: Date.now },
});
feedLikeSchema.index({ postId: 1, userId: 1 }, { unique: true });
feedLikeSchema.index({ userId: 1, postId: 1 });

const feedBookmarkSchema = new mongoose.Schema({
  postId: { type: ObjectId, ref: "feedPost", required: true },
  userId: { type: ObjectId, ref: "user", required: true },
  createdAt: { type: Date, default: Date.now },
});
feedBookmarkSchema.index({ userId: 1, postId: 1 }, { unique: true });
feedBookmarkSchema.index({ userId: 1, createdAt: -1, _id: -1 });

const followSchema = new mongoose.Schema({
  followerId: { type: ObjectId, ref: "user", required: true },
  followingId: { type: ObjectId, ref: "user", required: true },
  createdAt: { type: Date, default: Date.now },
});
followSchema.index({ followerId: 1, followingId: 1 }, { unique: true });
followSchema.index({ followingId: 1, createdAt: -1 });

const notificationSchema = new mongoose.Schema({
  recipientId: { type: ObjectId, ref: "user", required: true },
  actorId: { type: ObjectId, ref: "user", default: null },
  actorName: { type: String, default: "" },
  type: {
    type: String,
    enum: [
      "like",
      "comment",
      "reply",
      "mention",
      "follow",
      "reputation_transfer",
      "content_removed",
      "suspended",
      "support_reply",
    ],
    required: true,
  },
  postId: { type: ObjectId, ref: "feedPost", default: null },
  commentId: { type: ObjectId, ref: "feedComment", default: null },
  preview: { type: String, default: "" },
  read: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
});
notificationSchema.index({ recipientId: 1, createdAt: -1, _id: -1 });
notificationSchema.index({ recipientId: 1, read: 1 });

const reportSchema = new mongoose.Schema({
  postId: { type: ObjectId, ref: "feedPost", required: true },
  postAuthorId: { type: ObjectId, ref: "user", required: true },
  reporterId: { type: ObjectId, ref: "user", required: true },
  reason: {
    type: String,
    enum: ["spam", "harassment", "hate", "nsfw", "misinformation", "other"],
    required: true,
  },
  details: { type: String, default: "", maxlength: 1000 },
  status: {
    type: String,
    enum: ["pending", "dismissed", "actioned"],
    default: "pending",
  },
  resolvedBy: { type: ObjectId, ref: "user", default: null },
  resolvedAt: { type: Date, default: null },
  resolutionNote: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
});
reportSchema.index({ postId: 1, reporterId: 1 }, { unique: true });
reportSchema.index({ status: 1, createdAt: -1 });

export const FeedPost = mongoose.model("feedPost", feedPostSchema);
export const FeedComment = mongoose.model("feedComment", feedCommentSchema);
export const FeedLike = mongoose.model("feedLike", feedLikeSchema);
export const FeedBookmark = mongoose.model("feedBookmark", feedBookmarkSchema);
export const Follow = mongoose.model("follow", followSchema);
export const Notification = mongoose.model("notification", notificationSchema);
export const Report = mongoose.model("report", reportSchema);
