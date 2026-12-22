export const PLANS = {
  free: {
    id: "free",
    name: "Free",
    priceInr: 0,
    amountPaise: 0,
    interval: "month",
    dailyQuestionLimit: 1,
    bookmarkLimit: 5,
    badge: null,
    advancedSearch: false,
    searchPriority: 0,
    prioritySupport: false,
    profileVisibility: "standard",
    exclusiveCommunity: false,
    description: "Essential Q&A access for getting started.",
    features: [
      "1 question per day",
      "Basic keyword search",
      "Up to 5 saved bookmarks",
      "Standard profile visibility",
    ],
  },
  bronze: {
    id: "bronze",
    name: "Bronze",
    priceInr: 99,
    amountPaise: 9900,
    interval: "month",
    dailyQuestionLimit: 5,
    bookmarkLimit: 15,
    badge: "bronze",
    advancedSearch: true,
    searchPriority: 1,
    prioritySupport: false,
    profileVisibility: "standard",
    exclusiveCommunity: false,
    description: "More daily questions and advanced search filters.",
    features: [
      "5 questions per day",
      "Bronze profile badge",
      "Advanced search filters (tags, votes, status, date)",
      "Up to 15 saved bookmarks",
    ],
  },
  silver: {
    id: "silver",
    name: "Silver",
    priceInr: 299,
    amountPaise: 29900,
    interval: "month",
    dailyQuestionLimit: 15,
    bookmarkLimit: null,
    badge: "silver",
    advancedSearch: true,
    searchPriority: 2,
    prioritySupport: true,
    profileVisibility: "enhanced",
    exclusiveCommunity: false,
    description: "Built for active contributors with unlimited bookmarks.",
    features: [
      "15 questions per day",
      "Silver profile badge",
      "Priority support",
      "Enhanced profile visibility",
      "Unlimited bookmarks",
      "Advanced search filters",
    ],
  },
  gold: {
    id: "gold",
    name: "Gold",
    priceInr: 999,
    amountPaise: 99900,
    interval: "month",
    dailyQuestionLimit: null,
    bookmarkLimit: null,
    badge: "gold",
    advancedSearch: true,
    searchPriority: 3,
    prioritySupport: true,
    profileVisibility: "featured",
    exclusiveCommunity: true,
    description: "Unlimited posting, top search priority, and VIP community.",
    features: [
      "Unlimited question posting",
      "Gold profile badge",
      "Highest search priority",
      "Featured profile visibility",
      "Priority customer support",
      "Exclusive community features",
      "Unlimited bookmarks",
    ],
  },
};

export const PLAN_ORDER = ["free", "bronze", "silver", "gold"];

/** Return the active effective plan for a user document (downgrades expired plans to free). */
export function getEffectivePlanId(userDoc) {
  const sub = userDoc?.subscription;
  if (!sub || !sub.plan || sub.plan === "free") return "free";
  // A cancelled plan stays usable until the end of the period already paid for.
  if (!["active", "cancelled"].includes(sub.status)) return "free";
  if (!sub.renewalDate || new Date(sub.renewalDate) < new Date()) return "free";
  return PLANS[sub.plan] ? sub.plan : "free";
}

export function getEffectivePlan(userDoc) {
  return PLANS[getEffectivePlanId(userDoc)];
}
