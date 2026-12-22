import express from "express";
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  getComments,
  getFeed,
  getPost,
  getSuggestions,
  getTrendingHashtags,
  listConnections,
  reportPost,
  searchUsers,
  sharePost,
  toggleBookmark,
  toggleFollow,
  toggleLike,
  updateComment,
  updatePost,
} from "../controller/feed.js";
import auth, { optionalAuth, requireActive } from "../middleware/auth.js";

const router = express.Router();
const write = [auth, requireActive];

router.get("/", optionalAuth, getFeed);
router.get("/hashtags/trending", getTrendingHashtags);
router.get("/users/search", auth, searchUsers);
router.get("/users/suggestions", auth, getSuggestions);
router.get("/users/:userId/followers", listConnections("followers"));
router.get("/users/:userId/following", listConnections("following"));
router.post("/follow/:userId", ...write, toggleFollow);

router.patch("/comments/:commentId", ...write, updateComment);
router.delete("/comments/:commentId", auth, deleteComment);

router.post("/", ...write, createPost);
router.get("/:id", optionalAuth, getPost);
router.patch("/:id", ...write, updatePost);
router.delete("/:id", auth, deletePost);
router.post("/:id/like", ...write, toggleLike);
router.post("/:id/bookmark", auth, toggleBookmark);
router.post("/:id/share", optionalAuth, sharePost);
// Every signed-in, non-suspended member may report a post (one report per post).
router.post("/:id/report", ...write, reportPost);
router.get("/:id/comments", getComments);
router.post("/:id/comments", ...write, addComment);

export default router;
