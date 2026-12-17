import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

const deviceFields = {
  deviceId: { type: String, default: "" },
  browser: { type: String, default: "Unknown" },
  os: { type: String, default: "Unknown" },
  deviceType: { type: String, default: "desktop" },
  ip: { type: String, default: "" },
  location: { type: String, default: "" },
  userAgent: { type: String, default: "" },
};

/**
 * One row per issued login token. The JWT carries the session id, and every
 * authenticated request is checked against this row, so revoking or expiring it
 * immediately invalidates the token (it cannot be reused).
 */
const sessionSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: "user", required: true, index: true },
  ...deviceFields,
  createdAt: { type: Date, default: Date.now },
  lastActiveAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
  revokedAt: { type: Date, default: null },
  revokedReason: { type: String, default: "" },
});
sessionSchema.index({ userId: 1, revokedAt: 1 });

/** Audit log of login attempts, readable by administrators. */
const loginActivitySchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: "user", default: null, index: true },
  email: { type: String, default: "" },
  sessionId: { type: ObjectId, ref: "session", default: null },
  ...deviceFields,
  status: {
    type: String,
    enum: ["success", "failed", "otp_required", "otp_failed", "blocked"],
    required: true,
  },
  method: { type: String, default: "password" },
  newDevice: { type: Boolean, default: false },
  detail: { type: String, default: "" },
  createdAt: { type: Date, default: Date.now },
});
loginActivitySchema.index({ createdAt: -1, _id: -1 });

/** One-time passcodes (login on a new device, language change). Only a hash is stored. */
const otpSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: "user", required: true, index: true },
  purpose: { type: String, enum: ["login", "language"], required: true },
  channel: { type: String, enum: ["email", "sms"], required: true },
  codeHash: { type: String, required: true },
  attempts: { type: Number, default: 0 },
  meta: { type: mongoose.Schema.Types.Mixed, default: {} },
  consumedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, required: true },
});
// Let MongoDB purge OTP rows an hour after they expire.
otpSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });

export const Session = mongoose.model("session", sessionSchema);
export const LoginActivity = mongoose.model("loginActivity", loginActivitySchema);
export const Otp = mongoose.model("otp", otpSchema);
