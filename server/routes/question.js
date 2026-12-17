import express from "express";
import {
  Askquestion,
  deletequestion,
  getallquestion,
  reopenQuestion,
  votequestion,
  voteToClose,
} from "../controller/question.js";
import auth, {
  optionalAuth,
  requireActive,
  requireAdmin,
  requirePrivilege,
} from "../middleware/auth.js";

const router = express.Router();
router.post("/ask", auth, requireActive, Askquestion);
router.get("/getallquestion", optionalAuth, getallquestion);
router.delete("/delete/:id", auth, deletequestion);
router.patch("/vote/:id", auth, requireActive, votequestion);
router.post("/close/:id", auth, requireActive, requirePrivilege("vote_to_close"), voteToClose);
router.post("/reopen/:id", auth, requireAdmin, reopenQuestion);

export default router;
