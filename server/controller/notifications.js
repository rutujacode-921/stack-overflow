import mongoose from "mongoose";
import { Notification } from "../models/feed.js";

export const getNotifications = async (req, res) => {
  try {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 50);
    const filter = { recipientId: req.user._id };
    if (req.query.before && mongoose.Types.ObjectId.isValid(req.query.before)) {
      filter._id = { $lt: req.query.before };
    }
    if (req.query.unread === "true") filter.read = false;
    const rows = await Notification.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const unreadCount = await Notification.countDocuments({ recipientId: req.user._id, read: false });
    return res.status(200).json({
      notifications: page,
      nextBefore: hasMore ? page[page.length - 1]._id : null,
      unreadCount,
    });
  } catch (err) {
    console.error("getNotifications error:", err);
    return res.status(500).json({ message: "Failed to load notifications" });
  }
};

export const getUnreadCount = async (req, res) => {
  const unreadCount = await Notification.countDocuments({ recipientId: req.user._id, read: false });
  return res.status(200).json({ unreadCount });
};

export const markRead = async (req, res) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(404).json({ message: "Notification not found" });
  }
  await Notification.updateOne(
    { _id: req.params.id, recipientId: req.user._id },
    { $set: { read: true } }
  );
  return res.status(200).json({ ok: true });
};

export const markAllRead = async (req, res) => {
  await Notification.updateMany(
    { recipientId: req.user._id, read: false },
    { $set: { read: true } }
  );
  return res.status(200).json({ ok: true });
};
