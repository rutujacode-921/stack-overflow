import User from "../models/auth.js";
import { ReputationEvent } from "../models/reputation.js";

/** Points awarded or deducted for each kind of activity. */
export const REPUTATION_RULES = {
  answer_posted: { delta: 5, reason: "Posted an answer" },
  answer_accepted: { delta: 10, reason: "Answer marked as accepted" },
  answer_unaccepted: { delta: -10, reason: "Accepted answer was un-accepted" },
  answer_upvote_milestone: { delta: 5, reason: "Answer reached 5 upvotes" },
  question_upvote_milestone: { delta: 2, reason: "Question reached 10 upvotes" },
  profile_completed: { delta: 10, reason: "Completed profile (one-time bonus)" },
  downvote_received: { delta: -2, reason: "Received a downvote" },
  downvote_removed: { delta: 2, reason: "A downvote was withdrawn" },
  answer_deleted: { delta: -5, reason: "Deleted own answer" },
  content_removed_by_admin: {
    delta: -10,
    reason: "Content removed by an administrator for violating guidelines",
  },
};

/** Reputation needed to unlock each community privilege. */
export const PRIVILEGES = {
  comment_unrestricted: { min: 50, label: "Comment without restrictions" },
  edit_community_posts: { min: 100, label: "Edit community posts" },
  vote_to_close: { min: 250, label: "Vote to close questions" },
  report_content: { min: 500, label: "Report inappropriate content" },
};

/** Below the commenting threshold, users may post this many comments per day. */
export const RESTRICTED_DAILY_COMMENTS = 5;

export const TRANSFER_RULES = {
  minBalanceExclusive: 50,
  maxPerTransaction: 50,
  maxPerDay: 100,
};

export const isAdminUser = (userDoc) => {
  if (!userDoc) return false;
  if (userDoc.role === "admin") return true;
  const admins = String(process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return admins.includes(String(userDoc.email || "").toLowerCase());
};

export function hasPrivilege(userDoc, key) {
  if (isAdminUser(userDoc)) return true;
  return (userDoc?.reputation || 0) >= PRIVILEGES[key].min;
}

export function listPrivileges(userDoc) {
  return Object.entries(PRIVILEGES).map(([key, p]) => ({
    key,
    ...p,
    unlocked: hasPrivilege(userDoc, key),
  }));
}

/**
 * Atomically change a user's reputation and append a history entry.
 * `ruleKey` picks a rule from REPUTATION_RULES; `override` can supply a custom
 * delta/reason (used for transfers). Returns the new balance, or null when the
 * user no longer exists.
 */
export async function applyReputation(userId, ruleKey, extra = {}) {
  const rule = REPUTATION_RULES[ruleKey] || {};
  const delta = extra.delta ?? rule.delta;
  const reason = extra.reason ?? rule.reason;
  if (!userId || !delta) return null;

  const updated = await User.findByIdAndUpdate(
    userId,
    { $inc: { reputation: delta } },
    { new: true, projection: { reputation: 1 } }
  );
  if (!updated) return null;

  await ReputationEvent.create({
    userId,
    delta,
    balanceAfter: updated.reputation,
    type: ruleKey,
    reason,
    refType: extra.refType || "",
    refId: extra.refId ? String(extra.refId) : "",
    actorId: extra.actorId || null,
  });
  return updated.reputation;
}

/** Fields a profile needs before the one-time completion bonus is paid. */
export function isProfileComplete(userDoc) {
  return Boolean(
    userDoc?.name?.trim() &&
      userDoc?.about?.trim() &&
      (userDoc?.tags || []).filter((t) => String(t).trim()).length > 0 &&
      String(userDoc?.phone || "").replace(/\D/g, "").length >= 10
  );
}

/** Pay the profile-completion bonus once, guarded by an atomic flag flip. */
export async function maybeAwardProfileBonus(userDoc) {
  if (!userDoc || userDoc.profileBonusAwarded || !isProfileComplete(userDoc)) {
    return false;
  }
  const flipped = await User.findOneAndUpdate(
    { _id: userDoc._id, profileBonusAwarded: { $ne: true } },
    { $set: { profileBonusAwarded: true } }
  );
  if (!flipped) return false;
  await applyReputation(userDoc._id, "profile_completed", {
    refType: "profile",
    refId: userDoc._id,
  });
  return true;
}
