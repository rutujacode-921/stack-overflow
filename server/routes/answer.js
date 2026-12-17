import express from "express";
import { acceptAnswer, Askanswer, deleteanswer, voteAnswer } from "../controller/answer.js";
import auth, { requireActive } from "../middleware/auth.js";

const router = express.Router();

router.post("/postanswer/:id", auth, requireActive, Askanswer);
router.delete("/delete/:id", auth, deleteanswer);
router.patch("/vote/:questionId/:answerId", auth, requireActive, voteAnswer);
router.patch("/accept/:questionId/:answerId", auth, acceptAnswer);

export default router;
