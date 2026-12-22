import { getEffectivePlan } from "../config/plans.js";
import User from "../models/auth.js";
import CommunityPost from "../models/communityPost.js";
import Question from "../models/question.js";
import SupportTicket from "../models/supportTicket.js";

export const toggleBookmark = async (req, res) => {
  try {
    const { questionId } = req.params;
    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    }

    const exists = await Question.exists({ _id: questionId });
    if (!exists) {
      return res.status(404).json({ message: "Question not found", code: "NOT_FOUND" });
    }

    const bookmarks = (userDoc.bookmarks || []).map((id) => String(id));
    const alreadyBookmarked = bookmarks.includes(String(questionId));

    if (alreadyBookmarked) {
      userDoc.bookmarks = userDoc.bookmarks.filter(
        (id) => String(id) !== String(questionId)
      );
      await userDoc.save();
      return res.status(200).json({
        bookmarked: false,
        bookmarks: userDoc.bookmarks,
        message: "Removed from bookmarks",
      code: "BOOKMARK_REMOVED",
      });
    }

    const plan = getEffectivePlan(userDoc);
    if (plan.bookmarkLimit !== null && bookmarks.length >= plan.bookmarkLimit) {
      return res.status(403).json({
        message: `${plan.name} plan allows up to ${plan.bookmarkLimit} bookmarks. Upgrade to Silver or Gold for unlimited bookmarks.`,
        code: "BOOKMARK_LIMIT_REACHED",
        limit: plan.bookmarkLimit,
      });
    }

    userDoc.bookmarks.push(questionId);
    await userDoc.save();
    return res.status(200).json({
      bookmarked: true,
      bookmarks: userDoc.bookmarks,
      message: "Saved to bookmarks",
      code: "BOOKMARK_ADDED",
    });
  } catch (error) {
    console.error("toggleBookmark error:", error);
    return res.status(500).json({ message: "Failed to update bookmark" });
  }
};

export const getMyBookmarks = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid).populate("bookmarks");
    if (!userDoc) {
      return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    }
    const plan = getEffectivePlan(userDoc);
    return res.status(200).json({
      bookmarks: userDoc.bookmarks || [],
      limit: plan.bookmarkLimit,
    });
  } catch (error) {
    console.error("getMyBookmarks error:", error);
    return res.status(500).json({ message: "Failed to load bookmarks" });
  }
};

export const getMySupportTickets = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid);
    if (!userDoc) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    const plan = getEffectivePlan(userDoc);
    const tickets = await SupportTicket.find({ userId: userDoc._id }).sort({
      createdAt: -1,
    });
    return res.status(200).json({
      hasPrioritySupport: plan.prioritySupport,
      planId: plan.id,
      tickets,
    });
  } catch (error) {
    console.error("getMySupportTickets error:", error);
    return res.status(500).json({ message: "Failed to load support tickets" });
  }
};

export const createSupportTicket = async (req, res) => {
  try {
    const { subject, message } = req.body;
    if (!subject?.trim() || !message?.trim()) {
      return res
        .status(400)
        .json({ message: "Subject and message are required", code: "FIELDS_REQUIRED" });
    }
    const userDoc = await User.findById(req.userid);
    if (!userDoc) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });

    const plan = getEffectivePlan(userDoc);
    if (!plan.prioritySupport) {
      return res.status(403).json({
        message: "Priority Support requires a Silver or Gold subscription.",
        code: "PRIORITY_SUPPORT_REQUIRED",
      });
    }

    const ticket = await SupportTicket.create({
      userId: userDoc._id,
      userName: userDoc.name,
      userEmail: userDoc.email,
      plan: plan.id,
      priority: plan.id === "gold" ? "vip" : "high",
      subject: subject.trim(),
      message: message.trim(),
    });

    return res.status(201).json({
      message: "Priority support ticket submitted",
      ticket,
    });
  } catch (error) {
    console.error("createSupportTicket error:", error);
    return res.status(500).json({ message: "Failed to submit support ticket" });
  }
};

export const getCommunityPosts = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid);
    if (!userDoc) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });

    const plan = getEffectivePlan(userDoc);
    if (!plan.exclusiveCommunity) {
      return res.status(403).json({
        message: "Exclusive community features require a Gold membership.",
        code: "GOLD_REQUIRED",
      });
    }

    const posts = await CommunityPost.find().sort({ createdAt: -1 });
    return res.status(200).json({ posts });
  } catch (error) {
    console.error("getCommunityPosts error:", error);
    return res.status(500).json({ message: "Failed to load community posts" });
  }
};

export const createCommunityPost = async (req, res) => {
  try {
    const { title, content, category } = req.body;
    if (!title?.trim() || !content?.trim()) {
      return res.status(400).json({ message: "Title and content are required", code: "FIELDS_REQUIRED" });
    }
    const userDoc = await User.findById(req.userid);
    if (!userDoc) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });

    const plan = getEffectivePlan(userDoc);
    if (!plan.exclusiveCommunity) {
      return res.status(403).json({
        message: "Exclusive community features require a Gold membership.",
        code: "GOLD_REQUIRED",
      });
    }

    const post = await CommunityPost.create({
      userId: userDoc._id,
      authorName: userDoc.name,
      authorPlan: plan.id,
      title: title.trim(),
      content: content.trim(),
      category: category || "Architecture",
    });

    return res.status(201).json({ message: "Posted to Gold Lounge", post });
  } catch (error) {
    console.error("createCommunityPost error:", error);
    return res.status(500).json({ message: "Failed to create community post" });
  }
};

export const replyCommunityPost = async (req, res) => {
  try {
    const { postId } = req.params;
    const { body } = req.body;
    if (!body?.trim()) {
      return res.status(400).json({ message: "Reply text is required", code: "FIELDS_REQUIRED" });
    }
    const userDoc = await User.findById(req.userid);
    if (!userDoc) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });

    const plan = getEffectivePlan(userDoc);
    if (!plan.exclusiveCommunity) {
      return res.status(403).json({
        message: "Exclusive community features require a Gold membership.",
        code: "GOLD_REQUIRED",
      });
    }

    const updated = await CommunityPost.findByIdAndUpdate(
      postId,
      {
        $push: {
          replies: {
            userId: String(userDoc._id),
            authorName: userDoc.name,
            body: body.trim(),
          },
        },
      },
      { new: true }
    );
    if (!updated) {
      return res.status(404).json({ message: "Post not found", code: "NOT_FOUND" });
    }
    return res.status(200).json({ post: updated });
  } catch (error) {
    console.error("replyCommunityPost error:", error);
    return res.status(500).json({ message: "Failed to add reply" });
  }
};
