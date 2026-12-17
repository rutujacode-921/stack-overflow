import express from "express";
import {
  getNotifications,
  getUnreadCount,
  markAllRead,
  markRead,
} from "../controller/notifications.js";
import auth from "../middleware/auth.js";

const router = express.Router();
router.get("/", auth, getNotifications);
router.get("/unread-count", auth, getUnreadCount);
router.post("/read-all", auth, markAllRead);
router.post("/:id/read", auth, markRead);
export default router;
