import mongoose from "mongoose";
import { getEffectivePlan, PLANS } from "../config/plans.js";
import User from "../models/auth.js";
import question from "../models/question.js";

export const Askquestion = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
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

    const { postquestiondata } = req.body;
    const postques = new question({
      ...postquestiondata,
      userid: String(userDoc._id),
      userposted: postquestiondata?.userposted || userDoc.name,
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
    return res.status(400).json({ message: "question unavailable" });
  }
  try {
    await question.findByIdAndDelete(_id);
    return res.status(200).json({ message: "question deleted" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete question" });
  }
};

export const votequestion = async (req, res) => {
  const { id: _id } = req.params;
  const { value, userid } = req.body;
  if (!mongoose.Types.ObjectId.isValid(_id)) {
    return res.status(400).json({ message: "question unavailable" });
  }
  try {
    const questionDoc = await question.findById(_id);
    const upindex = questionDoc.upvote.findIndex((id) => id === String(userid));
    const downindex = questionDoc.downvote.findIndex(
      (id) => id === String(userid)
    );
    if (value === "upvote") {
      if (downindex !== -1) {
        questionDoc.downvote = questionDoc.downvote.filter(
          (id) => id !== String(userid)
        );
      }
      if (upindex === -1) {
        questionDoc.upvote.push(userid);
      } else {
        questionDoc.upvote = questionDoc.upvote.filter((id) => id !== String(userid));
      }
    } else if (value === "downvote") {
      if (upindex !== -1) {
        questionDoc.upvote = questionDoc.upvote.filter((id) => id !== String(userid));
      }
      if (downindex === -1) {
        questionDoc.downvote.push(userid);
      } else {
        questionDoc.downvote = questionDoc.downvote.filter(
          (id) => id !== String(userid)
        );
      }
    }
    const questionvote = await question.findByIdAndUpdate(_id, questionDoc, { new: true });
    return res.status(200).json({ data: questionvote });
  } catch (error) {
    return res.status(500).json({ message: "Failed to vote" });
  }
};
