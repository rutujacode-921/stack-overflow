import crypto from "node:crypto";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import {
  sendNewDeviceLoginEmail,
  sendPasswordResetEmail,
} from "../services/emailService.js";
import jwt from "jsonwebtoken";
import { getEffectivePlan, getEffectivePlanId } from "../config/plans.js";
import user, { SUPPORTED_LANGUAGES } from "../models/auth.js";
import { Follow } from "../models/feed.js";
import { LoginActivity, Otp, Session } from "../models/security.js";
import { isSuspended, sessionMaxAgeMs } from "../middleware/auth.js";
import { describeDevice, getDeviceInfo } from "../services/deviceInfo.js";
import {
  devEchoEnabled,
  issueOtp,
  maskEmail,
  maskPhone,
  OtpError,
  verifyOtp,
} from "../services/otpService.js";
import { sendSms } from "../services/smsService.js";
import {
  isAdminUser,
  listPrivileges,
  maybeAwardProfileBonus,
} from "../services/reputation.js";

/** Strip private fields. `self` keeps the fields only the owner should see. */
export function toPublicUser(doc, { self = false } = {}) {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.password;
  delete obj.lastPasswordResetRequestAt;
  delete obj.transferDay;
  delete obj.transferredToday;
  delete obj.trustedDevices;
  if (!self) {
    delete obj.email;
    delete obj.phone;
    delete obj.billingDetails;
    delete obj.bookmarks;
    delete obj.suspensionReason;
  }
  const plan = getEffectivePlan(obj);
  obj.effectivePlanId = plan.id;
  obj.profileVisibility = plan.profileVisibility;
  obj.isAdmin = isAdminUser(doc);
  obj.isSuspended = isSuspended(obj);
  obj.privileges = listPrivileges(doc);
  delete obj.role;
  return obj;
}

const sendOtpError = (res, err, fallback) => {
  if (err instanceof OtpError) {
    return res.status(err.status).json({ message: err.message, code: err.code });
  }
  console.error(fallback, err);
  return res.status(500).json({ message: fallback });
};

/** Create a server-side session and the JWT that points at it. */
async function issueSession(account, device) {
  const session = await Session.create({
    userId: account._id,
    ...device,
    expiresAt: new Date(Date.now() + sessionMaxAgeMs()),
  });
  const token = jwt.sign(
    { email: account.email, id: account._id, sid: String(session._id) },
    process.env.JWT_SECRET,
    { expiresIn: Math.floor(sessionMaxAgeMs() / 1000) }
  );
  return { token, session };
}

const recordLogin = (fields) =>
  LoginActivity.create(fields).catch((err) =>
    console.error("recordLogin error:", err.message)
  );

const isTrustedDevice = (account, deviceId) =>
  Boolean(deviceId) &&
  (account.trustedDevices || []).some((d) => d.deviceId === deviceId);

async function trustDevice(account, device) {
  if (!device.deviceId) return;
  await user.updateOne(
    { _id: account._id, "trustedDevices.deviceId": { $ne: device.deviceId } },
    {
      $push: {
        trustedDevices: {
          $each: [{ deviceId: device.deviceId, label: describeDevice(device) }],
          $slice: -20,
        },
      },
    }
  );
}

const normalizePhone = (value) => String(value || "").replace(/\D/g, "");

const LETTERS_LOWER = "abcdefghijklmnopqrstuvwxyz";
const LETTERS_UPPER = LETTERS_LOWER.toUpperCase();
const LETTERS = LETTERS_LOWER + LETTERS_UPPER;

/** Random password of uppercase and lowercase letters only (no digits or symbols). */
export function generateLetterPassword(length = 12) {
  const chars = [
    LETTERS_UPPER[crypto.randomInt(LETTERS_UPPER.length)],
    LETTERS_LOWER[crypto.randomInt(LETTERS_LOWER.length)],
  ];
  while (chars.length < length) {
    chars.push(LETTERS[crypto.randomInt(LETTERS.length)]);
  }
  // Fisher-Yates shuffle so the guaranteed upper/lower letters aren't always first.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

const isSameCalendarDay = (a, b) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export const Signup = async (req, res) => {
  const { name, email, password } = req.body;
  const phone = normalizePhone(req.body.phone);
  try {
    if (!name || !email || !password) {
      return res.status(400).json({ message: "All fields are required", code: "FIELDS_REQUIRED" });
    }
    if (phone && (phone.length < 10 || phone.length > 15)) {
      return res.status(400).json({ message: "Enter a valid phone number (10 to 15 digits)", code: "PHONE_INVALID" });
    }
    const exisitinguser = await user.findOne({ email });
    if (exisitinguser) {
      return res.status(400).json({ message: "User already exists", code: "USER_EXISTS" });
    }
    if (phone && (await user.exists({ phone }))) {
      return res.status(400).json({ message: "Phone number is already registered", code: "PHONE_TAKEN" });
    }
    const hashpassword = await bcrypt.hash(password, 12);
    const device = await getDeviceInfo(req);
    const newuser = await user.create({
      name,
      email,
      phone,
      password: hashpassword,
      // The device used to sign up is the account's first trusted device.
      trustedDevices: device.deviceId
        ? [{ deviceId: device.deviceId, label: describeDevice(device) }]
        : [],
    });
    const { token, session } = await issueSession(newuser, device);
    recordLogin({
      userId: newuser._id,
      email: newuser.email,
      sessionId: session._id,
      ...device,
      status: "success",
      method: "signup",
      newDevice: true,
    });
    return res.status(200).json({ data: toPublicUser(newuser, { self: true }), token });
  } catch (error) {
    console.error("Signup error:", error);
    return res.status(500).json({ message: "Something went wrong during signup" });
  }
};

export const Login = async (req, res) => {
  const { email, password } = req.body;
  try {
    const device = await getDeviceInfo(req);
    const exisitinguser = await user.findOne({ email });
    if (!exisitinguser) {
      recordLogin({ email: String(email || ""), ...device, status: "failed", detail: "unknown email" });
      return res.status(404).json({ message: "User does not exist", code: "USER_NOT_FOUND" });
    }

    const ispasswordcrct = await bcrypt.compare(
      String(password || ""),
      exisitinguser.password
    );
    if (!ispasswordcrct) {
      recordLogin({
        userId: exisitinguser._id,
        email: exisitinguser.email,
        ...device,
        status: "failed",
        detail: "wrong password",
      });
      return res.status(400).json({ message: "Invalid password", code: "INVALID_PASSWORD" });
    }

    // Unrecognised device: prove control of the email address first.
    if (!isTrustedDevice(exisitinguser, device.deviceId)) {
      const challenge = await issueOtp({
        user: exisitinguser,
        purpose: "login",
        channel: "email",
        meta: { deviceId: device.deviceId },
        subjectLine: `Someone is signing in from ${describeDevice(device)}. Enter this code to finish signing in`,
      });
      recordLogin({
        userId: exisitinguser._id,
        email: exisitinguser.email,
        ...device,
        status: "otp_required",
        newDevice: true,
      });
      return res.status(200).json({ otpRequired: true, ...challenge });
    }

    const { token, session } = await issueSession(exisitinguser, device);
    await user.updateOne(
      { _id: exisitinguser._id, "trustedDevices.deviceId": device.deviceId },
      { $set: { "trustedDevices.$.lastUsedAt": new Date() } }
    );
    recordLogin({
      userId: exisitinguser._id,
      email: exisitinguser.email,
      sessionId: session._id,
      ...device,
      status: "success",
      method: "password",
    });
    return res
      .status(200)
      .json({ data: toPublicUser(exisitinguser, { self: true }), token });
  } catch (error) {
    return sendOtpError(res, error, "Something went wrong during login");
  }
};

/** Second step of a login from an unrecognised device. */
export const verifyLoginOtp = async (req, res) => {
  const { challengeId, code, rememberDevice } = req.body || {};
  try {
    const device = await getDeviceInfo(req);
    let otp;
    try {
      otp = await verifyOtp({
        challengeId,
        purpose: "login",
        code,
        // The code is only valid on the device that requested it.
        precheck: (pending) => {
          if ((pending.meta?.deviceId || "") !== device.deviceId) {
            throw new OtpError(
              "This code was requested from a different device. Log in again here.",
              400,
              "OTP_DEVICE_MISMATCH"
            );
          }
        },
      });
    } catch (err) {
      if (err instanceof OtpError && err.code === "OTP_INVALID") {
        const pending = await Otp.findById(challengeId);
        if (pending) {
          recordLogin({ userId: pending.userId, ...device, status: "otp_failed" });
        }
      }
      throw err;
    }
    const account = await user.findById(otp.userId);
    if (!account) return res.status(404).json({ message: "User does not exist", code: "USER_NOT_FOUND" });

    if (rememberDevice) await trustDevice(account, device);
    const { token, session } = await issueSession(account, device);
    const now = new Date();
    recordLogin({
      userId: account._id,
      email: account.email,
      sessionId: session._id,
      ...device,
      status: "success",
      method: "password+otp",
      newDevice: true,
    });
    // Fire-and-forget: the login must not wait on SMTP.
    sendNewDeviceLoginEmail({ user: account, device, when: now }).catch(() => {});

    const fresh = await user.findById(account._id);
    return res.status(200).json({ data: toPublicUser(fresh, { self: true }), token });
  } catch (error) {
    return sendOtpError(res, error, "Failed to verify code");
  }
};

export const resendLoginOtp = async (req, res) => {
  const { challengeId } = req.body || {};
  try {
    if (!/^[a-f\d]{24}$/i.test(String(challengeId || ""))) {
      return res.status(400).json({ message: "Verification session not found. Log in again.", code: "OTP_NOT_FOUND" });
    }
    const previous = await Otp.findById(challengeId);
    if (!previous || previous.purpose !== "login") {
      return res.status(400).json({ message: "Verification session not found. Log in again.", code: "OTP_NOT_FOUND" });
    }
    const device = await getDeviceInfo(req);
    if ((previous.meta?.deviceId || "") !== device.deviceId) {
      return res.status(400).json({ message: "Log in again from this device.", code: "OTP_DEVICE_MISMATCH" });
    }
    const account = await user.findById(previous.userId);
    if (!account) return res.status(404).json({ message: "User does not exist", code: "USER_NOT_FOUND" });
    const challenge = await issueOtp({
      user: account,
      purpose: "login",
      channel: "email",
      meta: previous.meta,
      subjectLine: `Someone is signing in from ${describeDevice(device)}. Enter this code to finish signing in`,
    });
    return res.status(200).json({ otpRequired: true, ...challenge });
  } catch (error) {
    return sendOtpError(res, error, "Failed to resend code");
  }
};

export const logout = async (req, res) => {
  await Session.updateOne(
    { _id: req.sessionId },
    { $set: { revokedAt: new Date(), revokedReason: "logout" } }
  );
  return res.status(200).json({ message: "Logged out" });
};

const idleCutoff = () =>
  new Date(Date.now() - Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES || 1440) * 60 * 1000);

export const getSessions = async (req, res) => {
  try {
    // Lazily close sessions that have gone idle so the list reflects reality.
    await Session.updateMany(
      { userId: req.userid, revokedAt: null, lastActiveAt: { $lt: idleCutoff() } },
      { $set: { revokedAt: new Date(), revokedReason: "idle_timeout" } }
    );
    const sessions = await Session.find({
      userId: req.userid,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    })
      .sort({ lastActiveAt: -1 })
      .lean();
    const account = await user.findById(req.userid).select("trustedDevices");
    const trusted = new Set((account?.trustedDevices || []).map((d) => d.deviceId));
    return res.status(200).json({
      idleTimeoutMinutes: Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES || 1440),
      sessions: sessions.map((s) => ({
        _id: s._id,
        browser: s.browser,
        os: s.os,
        deviceType: s.deviceType,
        ip: s.ip,
        location: s.location,
        createdAt: s.createdAt,
        lastActiveAt: s.lastActiveAt,
        expiresAt: s.expiresAt,
        current: String(s._id) === req.sessionId,
        trustedDevice: trusted.has(s.deviceId),
      })),
      trustedDevices: (account?.trustedDevices || []).map((d) => ({
        deviceId: d.deviceId,
        label: d.label,
        addedAt: d.addedAt,
        lastUsedAt: d.lastUsedAt,
        current: d.deviceId === String(req.headers["x-device-id"] || ""),
      })),
    });
  } catch (error) {
    console.error("getSessions error:", error);
    return res.status(500).json({ message: "Failed to load sessions" });
  }
};

export const revokeSession = async (req, res) => {
  const { sessionId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(sessionId)) {
    return res.status(400).json({ message: "Session not found", code: "NOT_FOUND" });
  }
  const result = await Session.updateOne(
    { _id: sessionId, userId: req.userid, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: "revoked_by_user" } }
  );
  if (!result.matchedCount) return res.status(404).json({ message: "Session not found", code: "NOT_FOUND" });
  return res.status(200).json({
    message: "Session signed out",
    current: sessionId === req.sessionId,
  });
};

export const revokeOtherSessions = async (req, res) => {
  const result = await Session.updateMany(
    { userId: req.userid, revokedAt: null, _id: { $ne: req.sessionId } },
    { $set: { revokedAt: new Date(), revokedReason: "revoked_by_user" } }
  );
  return res
    .status(200)
    .json({
      message: `Signed out ${result.modifiedCount} other session(s)`,
      code: "SESSIONS_REVOKED_OTHERS",
      count: result.modifiedCount,
    });
};

export const removeTrustedDevice = async (req, res) => {
  const deviceId = String(req.params.deviceId || "");
  await user.updateOne(
    { _id: req.userid },
    { $pull: { trustedDevices: { deviceId } } }
  );
  return res.status(200).json({ message: "Device removed. It will need a code next time." });
};

export const getMyLoginHistory = async (req, res) => {
  const rows = await LoginActivity.find({ userId: req.userid })
    .sort({ createdAt: -1 })
    .limit(30)
    .select("-userAgent -email")
    .lean();
  return res.status(200).json({ activity: rows });
};

/** Step 1 of a language change: French verifies by email, every other language by SMS. */
export const requestLanguageChange = async (req, res) => {
  const language = String(req.body?.language || "");
  if (!SUPPORTED_LANGUAGES.includes(language)) {
    return res.status(400).json({ message: "Unsupported language", code: "LANGUAGE_UNSUPPORTED" });
  }
  try {
    const account = await user.findById(req.userid);
    if (account.preferredLanguage === language) {
      return res.status(200).json({ changed: true, language });
    }
    const channel = language === "fr" ? "email" : "sms";
    if (channel === "sms" && String(account.phone || "").replace(/\D/g, "").length < 10) {
      return res.status(400).json({
        message:
          "Add a mobile number to your profile first. Switching to this language is verified by an OTP sent to your phone.",
        code: "PHONE_REQUIRED",
      });
    }
    const challenge = await issueOtp({
      user: account,
      purpose: "language",
      channel,
      meta: { language },
      subjectLine: "Enter this code to confirm the change of your website language",
    });
    return res.status(200).json({ otpRequired: true, language, ...challenge });
  } catch (error) {
    return sendOtpError(res, error, "Failed to start language verification");
  }
};

export const verifyLanguageChange = async (req, res) => {
  const { challengeId, code } = req.body || {};
  try {
    const otp = await verifyOtp({
      challengeId,
      userId: req.userid,
      purpose: "language",
      code,
    });
    const language = otp.meta?.language;
    if (!SUPPORTED_LANGUAGES.includes(language)) {
      return res.status(400).json({ message: "Unsupported language", code: "LANGUAGE_UNSUPPORTED" });
    }
    const updated = await user.findByIdAndUpdate(
      req.userid,
      { $set: { preferredLanguage: language } },
      { new: true }
    );
    return res
      .status(200)
      .json({ changed: true, language, data: toPublicUser(updated, { self: true }) });
  } catch (error) {
    return sendOtpError(res, error, "Failed to verify code");
  }
};

/** The signed-in user's own full profile. */
export const getMe = async (req, res) => {
  return res.status(200).json({ data: toPublicUser(req.user, { self: true }) });
};

/** Public profile by id, with follow counts and whether the viewer follows them. */
export const getUserById = async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
  }
  try {
    const found = await user.findById(id);
    if (!found) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    const self = String(req.userid) === String(id);
    const isFollowing =
      req.userid && !self
        ? Boolean(await Follow.exists({ followerId: req.userid, followingId: id }))
        : false;
    return res
      .status(200)
      .json({ data: { ...toPublicUser(found, { self }), isFollowing } });
  } catch (error) {
    console.error("getUserById error:", error);
    return res.status(500).json({ message: "Failed to load user" });
  }
};

export const forgotPassword = async (req, res) => {
  const identifier = String(req.body?.identifier || "").trim();
  if (!identifier) {
    return res.status(400).json({ message: "Enter your registered email or phone number", code: "RESET_IDENTIFIER_INVALID" });
  }
  try {
    const isEmail = identifier.includes("@");
    const phone = normalizePhone(identifier);
    if (!isEmail && phone.length < 10) {
      return res.status(400).json({ message: "Enter a valid email address or phone number", code: "RESET_IDENTIFIER_INVALID" });
    }
    const account = await user.findOne(isEmail ? { email: identifier } : { phone });
    if (!account) {
      return res.status(404).json({
        message: `No account found with that ${isEmail ? "email address" : "phone number"}`,
        code: isEmail ? "RESET_EMAIL_NOT_FOUND" : "RESET_PHONE_NOT_FOUND",
      });
    }

    const now = new Date();
    if (
      account.lastPasswordResetRequestAt &&
      isSameCalendarDay(new Date(account.lastPasswordResetRequestAt), now)
    ) {
      return res.status(429).json({
        message: "You can use this option only one time per day.",
        code: "RESET_ONCE_PER_DAY",
      });
    }

    const newPassword = generateLetterPassword();
    account.password = await bcrypt.hash(newPassword, 12);
    account.lastPasswordResetRequestAt = now;
    await account.save();
    // A password reset signs the account out everywhere.
    await Session.updateMany(
      { userId: account._id, revokedAt: null },
      { $set: { revokedAt: now, revokedReason: "password_reset" } }
    );

    const { emailStatus, emailPreviewUrl } = await sendPasswordResetEmail({
      user: account,
      newPassword,
    });

    // A reset asked for by phone number is also delivered to that phone.
    let smsStatus = null;
    if (!isEmail) {
      ({ status: smsStatus } = await sendSms(
        account.phone,
        `Your new Code-Quest password is ${newPassword} . Use it to log in.`
      ));
    }

    const destinations = [maskEmail(account.email)];
    if (smsStatus === "sent" || smsStatus === "dev") destinations.unshift(maskPhone(account.phone));

    return res.status(200).json({
      message: `A new password has been sent to ${destinations.join(" and ")}.`,
      code: "RESET_SENT",
      destination: destinations.join(" / "),
      emailStatus,
      // The test-inbox link reveals the new password, so it is only returned in
      // local development (same rule as on-screen OTP codes), never in production.
      emailPreviewUrl: devEchoEnabled() ? emailPreviewUrl : null,
    });
  } catch (error) {
    console.error("forgotPassword error:", error);
    return res.status(500).json({ message: "Failed to reset password" });
  }
};

const VISIBILITY_WEIGHT = {
  gold: 3,
  silver: 2,
  bronze: 1,
  free: 0,
};

export const getallusers = async (req, res) => {
  try {
    const alluser = await user.find().select("-password");
    const enriched = alluser
      .map((u) => toPublicUser(u))
      .sort((a, b) => {
        const diff =
          (VISIBILITY_WEIGHT[b.effectivePlanId] || 0) -
          (VISIBILITY_WEIGHT[a.effectivePlanId] || 0);
        if (diff !== 0) return diff;
        return new Date(b.joinDate) - new Date(a.joinDate);
      });
    return res.status(200).json({ data: enriched });
  } catch (error) {
    console.error("getallusers error:", error);
    return res.status(500).json({ message: "Failed to load users" });
  }
};

export const updateprofile = async (req, res) => {
  const { id: _id } = req.params;
  const { name, about, tags } = req.body.editForm || {};
  if (!mongoose.Types.ObjectId.isValid(_id)) {
    return res.status(400).json({ message: "User unavailable" });
  }
  if (String(req.userid) !== String(_id)) {
    return res.status(403).json({ message: "You can only edit your own profile", code: "FORBIDDEN" });
  }
  try {
    const $set = {};
    if (typeof name === "string") {
      if (!name.trim()) return res.status(400).json({ message: "Name cannot be empty", code: "NAME_REQUIRED" });
      $set.name = name.trim().slice(0, 60);
    }
    if (typeof about === "string") $set.about = about.slice(0, 2000);
    if (Array.isArray(tags)) {
      $set.tags = [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 20);
    }
    const rawPhone = req.body.editForm?.phone;
    if (rawPhone !== undefined) {
      const phone = normalizePhone(rawPhone);
      if (phone && (phone.length < 10 || phone.length > 15)) {
        return res.status(400).json({ message: "Enter a valid phone number (10 to 15 digits)", code: "PHONE_INVALID" });
      }
      if (phone && (await user.exists({ phone, _id: { $ne: _id } }))) {
        return res.status(400).json({ message: "Phone number is already registered", code: "PHONE_TAKEN" });
      }
      $set.phone = phone;
    }
    let updated = await user.findByIdAndUpdate(_id, { $set }, { new: true });
    const awarded = await maybeAwardProfileBonus(updated);
    if (awarded) updated = await user.findById(_id);
    return res.status(200).json({
      data: toPublicUser(updated, { self: true }),
      profileBonusAwarded: awarded,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Failed to update profile" });
  }
};

export { getEffectivePlanId };
