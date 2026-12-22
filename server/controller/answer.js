import mongoose from "mongoose";
import question from "../models/question.js";
import { applyReputation } from "../services/reputation.js";

const ANSWER_UPVOTE_MILESTONE = 5;

const invalid = (...ids) => ids.some((id) => !mongoose.Types.ObjectId.isValid(String(id || "")));

export const Askanswer = async (req, res) => {
  const { id: _id } = req.params;
  if (invalid(_id)) {
    return res.status(400).json({ message: "question unavailable", code: "NOT_FOUND" });
  }
  const answerbody = String(req.body?.answerbody || "").trim();
  if (!answerbody) return res.status(400).json({ message: "Answer cannot be empty", code: "ANSWER_EMPTY" });
  try {
    const q = await question.findById(_id);
    if (!q) return res.status(404).json({ message: "question unavailable", code: "NOT_FOUND" });
    if (q.closed) {
      return res.status(403).json({ message: "This question is closed and no longer accepts answers", code: "QUESTION_CLOSED" });
    }
    q.answer.push({
      answerbody,
      useranswered: req.user.name,
      userid: String(req.user._id),
    });
    q.noofanswer = q.answer.length;
    await q.save();
    const created = q.answer[q.answer.length - 1];
    // Answering your own question earns nothing, so it can't be farmed.
    if (String(q.userid) !== String(req.user._id)) {
      await applyReputation(req.user._id, "answer_posted", {
        refType: "answer",
        refId: created._id,
      });
    }
    return res.status(200).json({ data: q, answer: created });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "something went wrong.." });
  }
};

export const deleteanswer = async (req, res) => {
  const { id: _id } = req.params;
  const { answerid } = req.body || {};
  if (invalid(_id)) return res.status(400).json({ message: "question unavailable", code: "NOT_FOUND" });
  if (invalid(answerid)) return res.status(400).json({ message: "answer unavailable", code: "NOT_FOUND" });
  try {
    const q = await question.findById(_id);
    const ans = q?.answer.id(answerid);
    if (!ans) return res.status(404).json({ message: "answer unavailable", code: "NOT_FOUND" });
    if (String(ans.userid) !== String(req.user._id)) {
      return res.status(403).json({ message: "You can only delete your own answers", code: "FORBIDDEN" });
    }
    const updatequestion = await question.updateOne(
      { _id },
      { $pull: { answer: { _id: answerid } }, $inc: { noofanswer: -1 } }
    );
    const ownQuestion = String(q.userid) === String(req.user._id);
    // Answers on your own question never earned points, so deleting one costs none.
    if (!ownQuestion) {
      await applyReputation(req.user._id, "answer_deleted", {
        refType: "answer",
        refId: answerid,
      });
      // The accepted-answer bonus is tied to the answer: it goes when the answer goes.
      if (ans.accepted) {
        await applyReputation(req.user._id, "answer_unaccepted", {
          reason: "Deleted an accepted answer (accepted bonus removed)",
          refType: "answer",
          refId: answerid,
        });
      }
    }
    return res.status(200).json({ data: updatequestion });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "something went wrong.." });
  }
};

/** Up/down vote an answer. Downvotes cost the author 2; 5 upvotes pay a one-time +5. */
export const voteAnswer = async (req, res) => {
  const { questionId, answerId } = req.params;
  const { value } = req.body || {};
  if (invalid(questionId, answerId)) return res.status(400).json({ message: "answer unavailable", code: "NOT_FOUND" });
  if (!["upvote", "downvote"].includes(value)) return res.status(400).json({ message: "Invalid vote" });
  try {
    const q = await question.findById(questionId);
    const ans = q?.answer.id(answerId);
    if (!ans) return res.status(404).json({ message: "answer unavailable", code: "NOT_FOUND" });
    const me = String(req.user._id);
    if (String(ans.userid) === me) {
      return res.status(400).json({ message: "You cannot vote on your own answer", code: "VOTE_OWN" });
    }

    const hadDown = ans.downvote.includes(me);
    const hadUp = ans.upvote.includes(me);
    ans.upvote = ans.upvote.filter((u) => u !== me);
    ans.downvote = ans.downvote.filter((u) => u !== me);
    if (value === "upvote" && !hadUp) ans.upvote.push(me);
    if (value === "downvote" && !hadDown) ans.downvote.push(me);
    const hasDown = ans.downvote.includes(me);

    let awardMilestone = false;
    if (!ans.upvoteBonusAwarded && ans.upvote.length >= ANSWER_UPVOTE_MILESTONE) {
      ans.upvoteBonusAwarded = true;
      awardMilestone = true;
    }
    await q.save();

    const ref = { refType: "answer", refId: ans._id, actorId: req.user._id };
    if (!hadDown && hasDown) await applyReputation(ans.userid, "downvote_received", ref);
    if (hadDown && !hasDown) await applyReputation(ans.userid, "downvote_removed", ref);
    if (awardMilestone) await applyReputation(ans.userid, "answer_upvote_milestone", ref);

    return res.status(200).json({ data: q, answer: ans });
  } catch (error) {
    console.error("voteAnswer error:", error);
    return res.status(500).json({ message: "Failed to vote" });
  }
};

/** The question's author marks (or un-marks) the accepted answer: +10 / -10 to the answerer. */
export const acceptAnswer = async (req, res) => {
  const { questionId, answerId } = req.params;
  if (invalid(questionId, answerId)) return res.status(400).json({ message: "answer unavailable", code: "NOT_FOUND" });
  try {
    const q = await question.findById(questionId);
    const ans = q?.answer.id(answerId);
    if (!ans) return res.status(404).json({ message: "answer unavailable", code: "NOT_FOUND" });
    if (String(q.userid) !== String(req.user._id)) {
      return res.status(403).json({ message: "Only the person who asked can accept an answer", code: "ACCEPT_NOT_OWNER" });
    }

    const changes = [];
    if (ans.accepted) {
      ans.accepted = false;
      changes.push([ans, "answer_unaccepted"]);
    } else {
      for (const other of q.answer) {
        if (other.accepted) {
          other.accepted = false;
          changes.push([other, "answer_unaccepted"]);
        }
      }
      ans.accepted = true;
      changes.push([ans, "answer_accepted"]);
    }
    await q.save();

    for (const [a, rule] of changes) {
      // Accepting your own answer earns nothing (and so costs nothing to undo).
      if (String(a.userid) !== String(q.userid)) {
        await applyReputation(a.userid, rule, { refType: "answer", refId: a._id, actorId: req.user._id });
      }
    }
    return res.status(200).json({ data: q });
  } catch (error) {
    console.error("acceptAnswer error:", error);
    return res.status(500).json({ message: "Failed to update accepted answer" });
  }
};
