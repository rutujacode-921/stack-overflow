import mongoose from "mongoose";
import { getEffectivePlan, PLANS } from "../config/plans.js";
import User from "../models/auth.js";
import question from "../models/question.js";
import { applyReputation } from "../services/reputation.js";

const QUESTION_UPVOTE_MILESTONE = 10;
const CLOSE_VOTES_REQUIRED = Number(process.env.CLOSE_VOTES_REQUIRED || 3);

export const Askquestion = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    }

    const plan = getEffectivePlan(userDoc);
    if (plan.dailyQuestionLimit !== null) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const usedToday = await question.countDocuments({
        userid: String(userDoc._id),
        askedon: { $gte: startOfDay },
      });

      if (usedToday >= plan.dailyQuestionLimit) {
        return res.status(403).json({
          message: `Daily question limit reached (${usedToday}/${plan.dailyQuestionLimit} on ${plan.name} plan). Upgrade your plan to post more questions today.`,
          code: "DAILY_LIMIT_REACHED",
          usedToday,
          limit: plan.dailyQuestionLimit,
          planId: plan.id,
        });
      }
    }

    // Only take the fields a user may set. Copying the whole body would let a
    // client back-date `askedon` (dodging the daily limit) or preset votes.
    const data = req.body?.postquestiondata || {};
    const title = String(data.questiontitle || "").trim();
    const body = String(data.questionbody || "").trim();
    const tags = (Array.isArray(data.questiontags) ? data.questiontags : [])
      .map((t) => String(t).trim())
      .filter(Boolean)
      .slice(0, 10);
    if (!title || !body || tags.length === 0) {
      return res
        .status(400)
        .json({ message: "Title, body and at least one tag are required", code: "QUESTION_INCOMPLETE" });
    }
    const postques = new question({
      questiontitle: title.slice(0, 300),
      questionbody: body.slice(0, 30000),
      questiontags: tags,
      userid: String(userDoc._id),
      userposted: userDoc.name,
    });
    await postques.save();
    return res.status(200).json({ data: postques });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Failed to post question" });
  }
};

export const getallquestion = async (req, res) => {
  try {
    const { q, tag, status, minVotes, dateRange, sort } = req.query;

    let requesterPlan = PLANS.free;
    if (req.userid) {
      const requester = await User.findById(req.userid).select("subscription");
      if (requester) {
        requesterPlan = getEffectivePlan(requester);
      }
    }

    const usingAdvancedFilters = Boolean(
      (tag && String(tag).trim()) ||
        (status && status !== "all") ||
        (minVotes !== undefined && minVotes !== "" && Number(minVotes) > 0) ||
        (dateRange && dateRange !== "all") ||
        (sort && sort !== "newest")
    );

    if (usingAdvancedFilters && !requesterPlan.advancedSearch) {
      return res.status(403).json({
        message:
          "Advanced search filters require a Bronze, Silver, or Gold subscription.",
        code: "ADVANCED_SEARCH_LOCKED",
      });
    }

    const filter = {};
    if (q && String(q).trim()) {
      const regex = new RegExp(String(q).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { questiontitle: regex },
        { questionbody: regex },
        { questiontags: regex },
      ];
    }

    if (tag && String(tag).trim()) {
      filter.questiontags = {
        $regex: new RegExp(`^${String(tag).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
      };
    }

    if (status === "unanswered") {
      filter.noofanswer = 0;
    } else if (status === "answered") {
      filter.noofanswer = { $gt: 0 };
    }

    if (dateRange === "today") {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      filter.askedon = { $gte: d };
    } else if (dateRange === "week") {
      filter.askedon = { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) };
    } else if (dateRange === "month") {
      filter.askedon = { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) };
    }

    const rawQuestions = await question.find(filter).sort({ askedon: -1 }).lean();

    // Map author IDs to their active plan for search priority & profile badges
    const userIds = [
      ...new Set(
        rawQuestions
          .map((item) => item.userid)
          .filter((id) => mongoose.Types.ObjectId.isValid(id))
      ),
    ];
    const authors = await User.find({ _id: { $in: userIds } })
      .select("_id subscription")
      .lean();
    const authorPlanMap = new Map();
    for (const a of authors) {
      authorPlanMap.set(String(a._id), getEffectivePlan(a));
    }

    let enriched = rawQuestions.map((item) => {
      const authorPlan = authorPlanMap.get(String(item.userid)) || PLANS.free;
      const netVotes = (item.upvote?.length || 0) - (item.downvote?.length || 0);
      return {
        ...item,
        authorPlan: authorPlan.id,
        authorSearchPriority: authorPlan.searchPriority,
        isPriorityBoosted: authorPlan.id === "gold",
        netVotes,
      };
    });

    if (minVotes !== undefined && minVotes !== "" && Number(minVotes) > 0) {
      const minV = Number(minVotes);
      enriched = enriched.filter((item) => item.netVotes >= minV);
    }

    enriched.sort((a, b) => {
      // Gold authors always get highest search priority during searches
      if (q && String(q).trim()) {
        const prioDiff = b.authorSearchPriority - a.authorSearchPriority;
        if (prioDiff !== 0) return prioDiff;
      }
      if (sort === "votes") {
        return b.netVotes - a.netVotes;
      }
      if (sort === "answers") {
        return (b.noofanswer || 0) - (a.noofanswer || 0);
      }
      // Default: Gold priority boost when not explicitly sorting, or newest
      if (!sort || sort === "newest") {
        if (b.authorSearchPriority === 3 && a.authorSearchPriority < 3) return -1;
        if (a.authorSearchPriority === 3 && b.authorSearchPriority < 3) return 1;
      }
      return new Date(b.askedon) - new Date(a.askedon);
    });

    return res.status(200).json({
      data: enriched,
      advancedAllowed: requesterPlan.advancedSearch,
      requesterPlan: requesterPlan.id,
    });
  } catch (error) {
    console.error("getallquestion error:", error);
    return res.status(500).json({ message: "Failed to load questions" });
  }
};

export const deletequestion = async (req, res) => {
  const { id: _id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(_id)) {
    return res.status(400).json({ message: "question unavailable", code: "NOT_FOUND" });
  }
  try {
    const q = await question.findById(_id).select("userid");
    if (!q) return res.status(404).json({ message: "question unavailable", code: "NOT_FOUND" });
    if (String(q.userid) !== String(req.user._id) && !req.isAdmin) {
      return res.status(403).json({ message: "You can only delete your own questions", code: "FORBIDDEN" });
    }
    await question.findByIdAndDelete(_id);
    return res.status(200).json({ message: "question deleted" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete question" });
  }
};

/** Vote on a question. Downvotes cost the author 2; reaching 10 upvotes pays a one-time +2. */
export const votequestion = async (req, res) => {
  const { id: _id } = req.params;
  const { value } = req.body || {};
  if (!mongoose.Types.ObjectId.isValid(_id)) {
    return res.status(400).json({ message: "question unavailable", code: "NOT_FOUND" });
  }
  if (!["upvote", "downvote"].includes(value)) {
    return res.status(400).json({ message: "Invalid vote" });
  }
  try {
    const questionDoc = await question.findById(_id);
    if (!questionDoc) return res.status(404).json({ message: "question unavailable", code: "NOT_FOUND" });
    const me = String(req.user._id);
    if (String(questionDoc.userid) === me) {
      return res.status(400).json({ message: "You cannot vote on your own question", code: "VOTE_OWN" });
    }
    const hadUp = questionDoc.upvote.includes(me);
    const hadDown = questionDoc.downvote.includes(me);
    questionDoc.upvote = questionDoc.upvote.filter((id) => id !== me);
    questionDoc.downvote = questionDoc.downvote.filter((id) => id !== me);
    if (value === "upvote" && !hadUp) questionDoc.upvote.push(me);
    if (value === "downvote" && !hadDown) questionDoc.downvote.push(me);
    const hasDown = questionDoc.downvote.includes(me);

    let awardMilestone = false;
    if (
      !questionDoc.upvoteBonusAwarded &&
      questionDoc.upvote.length >= QUESTION_UPVOTE_MILESTONE
    ) {
      questionDoc.upvoteBonusAwarded = true;
      awardMilestone = true;
    }
    await questionDoc.save();

    const ref = { refType: "question", refId: questionDoc._id, actorId: req.user._id };
    if (!hadDown && hasDown) await applyReputation(questionDoc.userid, "downvote_received", ref);
    if (hadDown && !hasDown) await applyReputation(questionDoc.userid, "downvote_removed", ref);
    if (awardMilestone) await applyReputation(questionDoc.userid, "question_upvote_milestone", ref);

    return res.status(200).json({ data: questionDoc });
  } catch (error) {
    console.error("votequestion error:", error);
    return res.status(500).json({ message: "Failed to vote" });
  }
};

/** Members with 250+ reputation vote to close; enough votes (or an admin) close it. */
export const voteToClose = async (req, res) => {
  const { id: _id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(_id)) {
    return res.status(400).json({ message: "question unavailable", code: "NOT_FOUND" });
  }
  try {
    const q = await question.findById(_id);
    if (!q) return res.status(404).json({ message: "question unavailable", code: "NOT_FOUND" });
    if (q.closed) return res.status(400).json({ message: "This question is already closed", code: "QUESTION_ALREADY_CLOSED" });
    const me = String(req.user._id);
    if (q.closeVotes.includes(me)) {
      q.closeVotes = q.closeVotes.filter((v) => v !== me);
    } else {
      q.closeVotes.push(me);
    }
    if (req.isAdmin || q.closeVotes.length >= CLOSE_VOTES_REQUIRED) {
      q.closed = true;
      q.closedAt = new Date();
    }
    await q.save();
    return res.status(200).json({
      data: q,
      closeVotesRequired: CLOSE_VOTES_REQUIRED,
      message: q.closed
        ? "Question closed"
        : `Close vote recorded (${q.closeVotes.length}/${CLOSE_VOTES_REQUIRED})`,
      code: q.closed ? "QUESTION_CLOSED_OK" : "CLOSE_VOTE_RECORDED",
      count: q.closeVotes.length,
      required: CLOSE_VOTES_REQUIRED,
    });
  } catch (error) {
    console.error("voteToClose error:", error);
    return res.status(500).json({ message: "Failed to vote to close" });
  }
};

export const reopenQuestion = async (req, res) => {
  const { id: _id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(_id)) {
    return res.status(400).json({ message: "question unavailable", code: "NOT_FOUND" });
  }
  const q = await question.findByIdAndUpdate(
    _id,
    { $set: { closed: false, closedAt: null, closeVotes: [] } },
    { new: true }
  );
  if (!q) return res.status(404).json({ message: "question unavailable", code: "NOT_FOUND" });
  return res.status(200).json({ data: q, message: "Question reopened" });
};
