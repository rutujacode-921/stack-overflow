import { Notification } from "../models/feed.js";

/**
 * Create an in-app notification. Never notifies users about their own actions,
 * and never throws (a failed notification must not fail the main request).
 */
export async function notify({ recipientId, actor, type, postId, commentId, preview }) {
  try {
    if (!recipientId) return;
    if (actor && String(actor._id) === String(recipientId)) return;
    await Notification.create({
      recipientId,
      actorId: actor?._id || null,
      actorName: actor?.name || "",
      type,
      postId: postId || null,
      commentId: commentId || null,
      preview: String(preview || "").slice(0, 140),
    });
  } catch (err) {
    console.error("notify error:", err.message);
  }
}
