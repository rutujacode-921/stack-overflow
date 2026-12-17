import express from "express";
import auth from "../middleware/auth.js";
import {
  createCommunityPost,
  createSupportTicket,
  getCommunityPosts,
  getMyBookmarks,
  getMySupportTickets,
  replyCommunityPost,
  toggleBookmark,
} from "../controller/features.js";

const router = express.Router();

router.get("/bookmarks", auth, getMyBookmarks);
router.post("/bookmarks/:questionId", auth, toggleBookmark);

router.get("/support", auth, getMySupportTickets);
router.post("/support", auth, createSupportTicket);

router.get("/community", auth, getCommunityPosts);
router.post("/community", auth, createCommunityPost);
router.post("/community/:postId/reply", auth, replyCommunityPost);

export default router;
