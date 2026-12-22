import mongoose from "mongoose";
import User from "../models/auth.js";
import { FeedPost, Report } from "../models/feed.js";
import Question from "../models/question.js";
import { LoginActivity, Session } from "../models/security.js";
import SupportTicket from "../models/supportTicket.js";
import { notify } from "../services/notify.js";
import { applyReputation } from "../services/reputation.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || "")) && /^[a-f\d]{24}$/i.test(String(v));

/** After this many guideline strikes a user is suspended automatically. */
const AUTO_SUSPEND_STRIKES = Number(process.env.AUTO_SUSPEND_STRIKES || 3);
const AUTO_SUSPEND_DAYS = Number(process.env.AUTO_SUSPEND_DAYS || 7);

async function suspend(userId, days, reason, admin) {
  const until = new Date(Date.now() + days * 86400000);
  await User.updateOne(
    { _id: userId },
    { $set: { suspendedUntil: until, suspensionReason: reason } }
  );
  // Sign the suspended account out everywhere.
  await Session.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: "suspended" } }
  );
  notify({
    recipientId: userId,
    actor: admin,
    type: "suspended",
    preview: `Suspended until ${until.toUTCString()}: ${reason}`,
  });
  return until;
}

/**
 * Penalise the author of removed content: -10 reputation, one strike, and an
 * automatic suspension when strikes reach the threshold (repeat offenders).
 */
async function penalise(authorId, { refType, refId, reason, admin }) {
  if (!authorId || !isId(authorId)) return { autoSuspendedUntil: null };
  await applyReputation(authorId, "content_removed_by_admin", {
    refType,
    refId,
    actorId: admin._id,
  });
  const updated = await User.findByIdAndUpdate(
    authorId,
    { $inc: { strikes: 1 } },
    { new: true }
  );
  notify({ recipientId: authorId, actor: admin, type: "content_removed", preview: reason });
  let autoSuspendedUntil = null;
  if (updated && updated.strikes >= AUTO_SUSPEND_STRIKES && updated.strikes % AUTO_SUSPEND_STRIKES === 0) {
    autoSuspendedUntil = await suspend(
      authorId,
      AUTO_SUSPEND_DAYS,
      `Automatic suspension after ${updated.strikes} guideline violations`,
      admin
    );
  }
  return { strikes: updated?.strikes || 0, autoSuspendedUntil };
}

/* ----------------------------- reports ----------------------------- */

export const listReports = async (req, res) => {
  try {
    const status = ["pending", "dismissed", "actioned"].includes(req.query.status)
      ? req.query.status
      : "pending";
    // Group reports by post so moderators handle each post once.
    const groups = await Report.aggregate([
      { $match: { status } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: "$postId",
          count: { $sum: 1 },
          reasons: { $addToSet: "$reason" },
          latest: { $first: "$createdAt" },
          postAuthorId: { $first: "$postAuthorId" },
          reports: {
            $push: { _id: "$_id", reporterId: "$reporterId", reason: "$reason", details: "$details", createdAt: "$createdAt", resolutionNote: "$resolutionNote" },
          },
        },
      },
      { $sort: { count: -1, latest: -1 } },
      { $limit: 100 },
    ]);
    const postIds = groups.map((g) => g._id);
    const userIds = [
      ...new Set(groups.flatMap((g) => [String(g.postAuthorId), ...g.reports.map((r) => String(r.reporterId))])),
    ];
    const [posts, users] = await Promise.all([
      FeedPost.find({ _id: { $in: postIds } }).lean(),
      User.find({ _id: { $in: userIds } }).select("name strikes suspendedUntil reputation").lean(),
    ]);
    const postMap = new Map(posts.map((p) => [String(p._id), p]));
    const userMap = new Map(users.map((u) => [String(u._id), u]));
    return res.status(200).json({
      reports: groups.map((g) => {
        const author = userMap.get(String(g.postAuthorId));
        const post = postMap.get(String(g._id));
        return {
          postId: g._id,
          count: g.count,
          reasons: g.reasons,
          latest: g.latest,
          post: post
            ? {
                _id: post._id,
                content: post.content,
                images: post.images,
                code: post.code,
                createdAt: post.createdAt,
                deletedAt: post.deletedAt,
                removedByAdmin: post.removedByAdmin,
              }
            : null,
          author: author
            ? {
                _id: author._id,
                name: author.name,
                strikes: author.strikes || 0,
                reputation: author.reputation || 0,
                suspendedUntil: author.suspendedUntil,
              }
            : null,
          reports: g.reports.map((r) => ({
            ...r,
            reporterName: userMap.get(String(r.reporterId))?.name || "Unknown",
          })),
        };
      }),
    });
  } catch (err) {
    console.error("listReports error:", err);
    return res.status(500).json({ message: "Failed to load reports" });
  }
};

export const dismissReports = async (req, res) => {
  const { postId } = req.params;
  if (!isId(postId)) return res.status(404).json({ message: "Post not found" });
  const result = await Report.updateMany(
    { postId, status: "pending" },
    {
      $set: {
        status: "dismissed",
        resolvedBy: req.user._id,
        resolvedAt: new Date(),
        resolutionNote: String(req.body?.note || "No violation found").slice(0, 500),
      },
    }
  );
  return res.status(200).json({ message: `Dismissed ${result.modifiedCount} report(s)` });
};

/**
 * Remove a member's feed post as a moderator: hide it, penalise the author
 * (-10, strike, auto-suspension for repeat offenders) and close its reports.
 */
export async function moderatorRemovePost(post, reasonText, admin) {
  const reason = String(reasonText || "Violated community guidelines").slice(0, 500);
  let penalty = { autoSuspendedUntil: null };
  if (!post.removedByAdmin) {
    post.deletedAt = post.deletedAt || new Date();
    post.removedByAdmin = true;
    post.removalReason = reason;
    await post.save();
    penalty = await penalise(post.authorId, {
      refType: "feedPost",
      refId: post._id,
      reason: `Your post was removed: ${reason}`,
      admin,
    });
  }
  await Report.updateMany(
    { postId: post._id, status: "pending" },
    { $set: { status: "actioned", resolvedBy: admin._id, resolvedAt: new Date(), resolutionNote: reason } }
  );
  return penalty;
}

/** Remove a reported (or any) feed post for violating guidelines. */
export const removePost = async (req, res) => {
  try {
    const { postId } = req.params;
    const post = isId(postId) ? await FeedPost.findById(postId) : null;
    if (!post) return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    const penalty = await moderatorRemovePost(post, req.body?.reason, req.user);
    return res.status(200).json({ message: "Post removed and author penalised", code: "POST_REMOVED", ...penalty });
  } catch (err) {
    console.error("removePost error:", err);
    return res.status(500).json({ message: "Failed to remove post" });
  }
};

export const removeQuestion = async (req, res) => {
  const { questionId } = req.params;
  const q = isId(questionId) ? await Question.findById(questionId) : null;
  if (!q) return res.status(404).json({ message: "Question not found" });
  const reason = String(req.body?.reason || "Violated community guidelines").slice(0, 500);
  await Question.deleteOne({ _id: q._id });
  const penalty = await penalise(q.userid, {
    refType: "question",
    refId: q._id,
    reason: `Your question "${q.questiontitle}" was removed: ${reason}`,
    admin: req.user,
  });
  return res.status(200).json({ message: "Question removed and author penalised", ...penalty });
};

export const removeAnswer = async (req, res) => {
  const { questionId, answerId } = req.params;
  const q = isId(questionId) ? await Question.findById(questionId) : null;
  const ans = q?.answer.id(answerId);
  if (!ans) return res.status(404).json({ message: "Answer not found" });
  const reason = String(req.body?.reason || "Violated community guidelines").slice(0, 500);
  await Question.updateOne(
    { _id: q._id },
    { $pull: { answer: { _id: ans._id } }, $inc: { noofanswer: -1 } }
  );
  const penalty = await penalise(ans.userid, {
    refType: "answer",
    refId: ans._id,
    reason: `Your answer on "${q.questiontitle}" was removed: ${reason}`,
    admin: req.user,
  });
  return res.status(200).json({ message: "Answer removed and author penalised", ...penalty });
};

/* ------------------------------ users ------------------------------ */

export const listUsers = async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 50);
  const filter = q
    ? {
        $or: [
          { name: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
          { email: { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } },
        ],
      }
    : {};
  if (req.query.flagged === "true") filter.strikes = { $gt: 0 };
  const users = await User.find(filter)
    .sort({ strikes: -1, joinDate: -1 })
    .limit(100)
    .select("name email reputation strikes suspendedUntil suspensionReason role joinDate")
    .lean();
  return res.status(200).json({ users });
};

export const suspendUser = async (req, res) => {
  const { userId } = req.params;
  if (!isId(userId)) return res.status(404).json({ message: "User not found" });
  if (String(userId) === String(req.user._id)) {
    return res.status(400).json({ message: "You cannot suspend yourself" });
  }
  const days = Number(req.body?.days);
  if (!Number.isFinite(days) || days < 1 || days > 3650) {
    return res.status(400).json({ message: "Suspension must be between 1 and 3650 days" });
  }
  const reason = String(req.body?.reason || "").trim().slice(0, 500);
  if (!reason) return res.status(400).json({ message: "Give a reason for the suspension" });
  if (!(await User.exists({ _id: userId }))) return res.status(404).json({ message: "User not found" });
  const until = await suspend(userId, days, reason, req.user);
  return res.status(200).json({ message: "User suspended", suspendedUntil: until });
};

export const unsuspendUser = async (req, res) => {
  const { userId } = req.params;
  if (!isId(userId)) return res.status(404).json({ message: "User not found" });
  await User.updateOne(
    { _id: userId },
    { $set: { suspendedUntil: null, suspensionReason: "" } }
  );
  return res.status(200).json({ message: "Suspension lifted" });
};

/* -------------------------- login activity ------------------------- */

export const getLoginActivity = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
    const filter = {};
    if (isId(req.query.userId)) filter.userId = req.query.userId;
    if (["success", "failed", "otp_required", "otp_failed", "blocked"].includes(req.query.status)) {
      filter.status = req.query.status;
    }
    if (req.query.email) {
      filter.email = { $regex: String(req.query.email).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    }
    if (isId(req.query.before)) filter._id = { $lt: req.query.before };
    const rows = await LoginActivity.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);

    const since = new Date(Date.now() - 86400000);
    const [last24h] = await LoginActivity.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: null,
          success: { $sum: { $cond: [{ $eq: ["$status", "success"] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $in: ["$status", ["failed", "otp_failed"]] }, 1, 0] } },
          newDevices: { $sum: { $cond: [{ $and: ["$newDevice", { $eq: ["$status", "success"] }] }, 1, 0] } },
          ips: { $addToSet: "$ip" },
        },
      },
    ]);
    const activeSessions = await Session.countDocuments({ revokedAt: null, expiresAt: { $gt: new Date() } });

    return res.status(200).json({
      activity: page,
      nextBefore: hasMore ? page[page.length - 1]._id : null,
      summary: {
        success24h: last24h?.success || 0,
        failed24h: last24h?.failed || 0,
        newDevices24h: last24h?.newDevices || 0,
        uniqueIps24h: last24h?.ips?.length || 0,
        activeSessions,
      },
    });
  } catch (err) {
    console.error("getLoginActivity error:", err);
    return res.status(500).json({ message: "Failed to load login activity" });
  }
};

/* --------------------------- support tickets --------------------------- */

/** Priority-support inbox: Gold (vip) tickets before Silver (high), oldest first. */
export const listSupportTickets = async (req, res) => {
  try {
    const status = ["open", "in_progress", "resolved"].includes(req.query.status)
      ? req.query.status
      : null;
    const filter = status ? { status } : { status: { $ne: "resolved" } };
    const tickets = await SupportTicket.find(filter).limit(200).lean();
    const rank = { vip: 0, high: 1 };
    tickets.sort(
      (a, b) =>
        (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2) ||
        new Date(a.createdAt) - new Date(b.createdAt)
    );
    const counts = await SupportTicket.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]);
    return res.status(200).json({
      tickets,
      counts: Object.fromEntries(counts.map((c) => [c._id, c.n])),
    });
  } catch (err) {
    console.error("listSupportTickets error:", err);
    return res.status(500).json({ message: "Failed to load support tickets" });
  }
};

/** Reply to a ticket and/or change its status; the member gets a notification. */
export const updateSupportTicket = async (req, res) => {
  try {
    const { ticketId } = req.params;
    if (!isId(ticketId)) return res.status(404).json({ message: "Ticket not found" });
    const ticket = await SupportTicket.findById(ticketId);
    if (!ticket) return res.status(404).json({ message: "Ticket not found" });

    const reply = String(req.body?.reply || "").trim().slice(0, 5000);
    const status = req.body?.status;
    if (status !== undefined && !["open", "in_progress", "resolved"].includes(status)) {
      return res.status(400).json({ message: "Invalid status" });
    }
    if (!reply && status === undefined) {
      return res.status(400).json({ message: "Write a reply or choose a status" });
    }
    if (reply) {
      ticket.adminReply = reply;
      ticket.repliedAt = new Date();
      ticket.repliedBy = req.user._id;
      if (status === undefined && ticket.status === "open") ticket.status = "in_progress";
    }
    if (status !== undefined) ticket.status = status;
    await ticket.save();

    if (reply) {
      notify({
        recipientId: ticket.userId,
        actor: req.user,
        type: "support_reply",
        preview: `${ticket.subject}: ${reply}`,
      });
    }
    return res.status(200).json({ message: "Ticket updated", ticket });
  } catch (err) {
    console.error("updateSupportTicket error:", err);
    return res.status(500).json({ message: "Failed to update ticket" });
  }
};
