import mongoose from "mongoose";

const billingSchema = new mongoose.Schema(
  {
    fullName: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    postalCode: { type: String, default: "" },
    country: { type: String, default: "India" },
    gstin: { type: String, default: "" },
  },
  { _id: false }
);

const subscriptionSchema = new mongoose.Schema(
  {
    plan: {
      type: String,
      enum: ["free", "bronze", "silver", "gold"],
      default: "free",
    },
    status: {
      type: String,
      enum: ["active", "cancelled", "expired", "free"],
      default: "free",
    },
    startDate: { type: Date, default: null },
    renewalDate: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    lastPaymentId: { type: String, default: null },
    lastInvoiceNumber: { type: String, default: null },
  },
  { _id: false }
);

const trustedDeviceSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true },
    label: { type: String, default: "" },
    addedAt: { type: Date, default: Date.now },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

export const SUPPORTED_LANGUAGES = ["en", "es", "hi", "pt", "zh", "fr"];

const userschema = mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true },
  password: { type: String, required: true },
  // Optional; stored as digits only so it can be used to look up the account.
  phone: { type: String, default: "" },
  lastPasswordResetRequestAt: { type: Date, default: null },
  about: { type: String },
  tags: { type: [String] },
  joinDate: { type: Date, default: Date.now },
  subscription: { type: subscriptionSchema, default: () => ({}) },
  billingDetails: { type: billingSchema, default: () => ({}) },
  bookmarks: [{ type: mongoose.Schema.Types.ObjectId, ref: "question" }],

  // Access control & moderation
  role: { type: String, enum: ["user", "admin"], default: "user" },
  strikes: { type: Number, default: 0 },
  suspendedUntil: { type: Date, default: null },
  suspensionReason: { type: String, default: "" },

  // Localisation
  preferredLanguage: { type: String, enum: SUPPORTED_LANGUAGES, default: "en" },

  // Login security
  trustedDevices: { type: [trustedDeviceSchema], default: [] },

  // Reputation
  reputation: { type: Number, default: 0 },
  profileBonusAwarded: { type: Boolean, default: false },
  // Rolling per-calendar-day transfer counter, updated atomically with the balance.
  transferDay: { type: String, default: "" },
  transferredToday: { type: Number, default: 0 },

  // Social graph counters (denormalised from the follow collection)
  followersCount: { type: Number, default: 0 },
  followingCount: { type: Number, default: 0 },
});
export default mongoose.model("user", userschema);
