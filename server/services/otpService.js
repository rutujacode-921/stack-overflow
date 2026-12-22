import crypto from "node:crypto";
import { Otp } from "../models/security.js";
import { sendOtpEmail } from "./emailService.js";
import { sendSms } from "./smsService.js";

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_MS = 30 * 1000;

const hashCode = (code) =>
  crypto.createHmac("sha256", process.env.JWT_SECRET || "otp").update(code).digest("hex");

export const devEchoEnabled = () =>
  process.env.OTP_DEV_ECHO
    ? process.env.OTP_DEV_ECHO === "true"
    : process.env.NODE_ENV !== "production";

export const maskEmail = (email = "") => {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 2)}${"*".repeat(Math.max(local.length - 2, 1))}@${domain}`;
};

export const maskPhone = (phone = "") => {
  const d = String(phone).replace(/\D/g, "");
  return d.length <= 4 ? d : `${"*".repeat(d.length - 4)}${d.slice(-4)}`;
};

export class OtpError extends Error {
  constructor(message, status = 400, code = "OTP_INVALID") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Create a 6-digit OTP for a user and deliver it over email or SMS.
 * Returns what the client may show: a challenge id, masked destination and,
 * only in development without a real provider, a preview link or the code.
 */
export async function issueOtp({ user, purpose, channel, meta = {}, subjectLine }) {
  const recent = await Otp.findOne({
    userId: user._id,
    purpose,
    consumedAt: null,
    createdAt: { $gt: new Date(Date.now() - RESEND_COOLDOWN_MS) },
  });
  if (recent) {
    throw new OtpError(
      "Please wait 30 seconds before requesting another code.",
      429,
      "OTP_COOLDOWN"
    );
  }

  // Only the newest code for a given purpose stays valid.
  await Otp.updateMany(
    { userId: user._id, purpose, consumedAt: null },
    { $set: { consumedAt: new Date() } }
  );

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const otp = await Otp.create({
    userId: user._id,
    purpose,
    channel,
    codeHash: hashCode(code),
    meta,
    expiresAt: new Date(Date.now() + OTP_TTL_MS),
  });

  const result = {
    challengeId: String(otp._id),
    channel,
    expiresInSeconds: OTP_TTL_MS / 1000,
  };

  if (channel === "email") {
    const { emailStatus, emailPreviewUrl } = await sendOtpEmail({
      user,
      code,
      subjectLine,
    });
    if (emailStatus === "failed") {
      throw new OtpError("Could not send the verification email. Try again.", 502, "OTP_SEND_FAILED");
    }
    result.destination = maskEmail(user.email);
    if (emailPreviewUrl) result.devPreviewUrl = emailPreviewUrl;
    if (emailStatus === "preview" && !emailPreviewUrl && devEchoEnabled()) result.devCode = code;
  } else {
    const { status } = await sendSms(
      user.phone,
      `${code} is your Code-Quest verification code. It expires in 10 minutes.`
    );
    if (status === "failed") {
      throw new OtpError("Could not send the SMS. Try again.", 502, "OTP_SEND_FAILED");
    }
    result.destination = maskPhone(user.phone);
    if (status === "dev" && devEchoEnabled()) result.devCode = code;
  }
  return result;
}

/**
 * Check a code against a challenge. Consumes the challenge on success.
 * `precheck(otp)` runs before the code is checked or consumed (e.g. to bind a
 * login code to the requesting device) and may throw an OtpError.
 */
export async function verifyOtp({ challengeId, userId, purpose, code, precheck }) {
  if (!challengeId || !/^[a-f\d]{24}$/i.test(String(challengeId))) {
    throw new OtpError("Verification session not found. Request a new code.", 400, "OTP_NOT_FOUND");
  }
  const otp = await Otp.findById(challengeId);
  if (
    !otp ||
    otp.purpose !== purpose ||
    (userId && String(otp.userId) !== String(userId))
  ) {
    throw new OtpError("Verification session not found. Request a new code.", 400, "OTP_NOT_FOUND");
  }
  if (otp.consumedAt) {
    throw new OtpError("This code was already used or replaced. Request a new one.", 400, "OTP_USED");
  }
  if (otp.expiresAt < new Date()) {
    throw new OtpError("This code has expired. Request a new one.", 400, "OTP_EXPIRED");
  }
  if (otp.attempts >= MAX_ATTEMPTS) {
    throw new OtpError("Too many wrong attempts. Request a new code.", 429, "OTP_LOCKED");
  }

  if (precheck) precheck(otp);

  const supplied = hashCode(String(code || "").trim());
  const ok =
    supplied.length === otp.codeHash.length &&
    crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(otp.codeHash));
  if (!ok) {
    otp.attempts += 1;
    await otp.save();
    const left = MAX_ATTEMPTS - otp.attempts;
    throw new OtpError(
      left > 0 ? `Incorrect code. ${left} attempt(s) left.` : "Too many wrong attempts. Request a new code.",
      400,
      "OTP_INVALID"
    );
  }

  // Atomic consume so the same code can't be redeemed twice in parallel.
  const consumed = await Otp.findOneAndUpdate(
    { _id: otp._id, consumedAt: null },
    { $set: { consumedAt: new Date() } },
    { new: true }
  );
  if (!consumed) {
    throw new OtpError("This code was already used. Request a new one.", 400, "OTP_USED");
  }
  return consumed;
}
