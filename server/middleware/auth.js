import jwt from "jsonwebtoken";
import User from "../models/auth.js";
import { Session } from "../models/security.js";
import { hasPrivilege, isAdminUser, PRIVILEGES } from "../services/reputation.js";

const idleTimeoutMs = () =>
  Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES || 1440) * 60 * 1000;
export const sessionMaxAgeMs = () =>
  Number(process.env.SESSION_MAX_AGE_DAYS || 7) * 24 * 60 * 60 * 1000;

// Avoid a DB write on every request: only bump lastActiveAt once a minute.
const ACTIVITY_WRITE_INTERVAL_MS = 60 * 1000;

class AuthError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** Validate the bearer token and its server-side session. Throws AuthError. */
async function resolveSession(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) {
    throw new AuthError("Authentication required", "AUTH_REQUIRED");
  }
  const token = authHeader.slice(7).trim();
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new AuthError("Invalid or expired token", "SESSION_EXPIRED");
  }
  if (!decoded?.id || !decoded?.sid) {
    // Tokens issued before session tracking existed are no longer accepted.
    throw new AuthError("Please log in again", "SESSION_EXPIRED");
  }

  const session = await Session.findById(decoded.sid);
  if (!session || String(session.userId) !== String(decoded.id)) {
    throw new AuthError("Session not found. Please log in again", "SESSION_REVOKED");
  }
  if (session.revokedAt) {
    throw new AuthError(
      session.revokedReason === "idle_timeout"
        ? "Your session expired due to inactivity. Please log in again"
        : "This session was signed out. Please log in again",
      session.revokedReason === "idle_timeout" ? "SESSION_EXPIRED" : "SESSION_REVOKED"
    );
  }

  const now = Date.now();
  if (session.expiresAt.getTime() < now) {
    await Session.updateOne(
      { _id: session._id },
      { $set: { revokedAt: new Date(), revokedReason: "expired" } }
    );
    throw new AuthError("Your session has expired. Please log in again", "SESSION_EXPIRED");
  }
  if (now - session.lastActiveAt.getTime() > idleTimeoutMs()) {
    await Session.updateOne(
      { _id: session._id },
      { $set: { revokedAt: new Date(), revokedReason: "idle_timeout" } }
    );
    throw new AuthError(
      "Your session expired due to inactivity. Please log in again",
      "SESSION_EXPIRED"
    );
  }

  // A token copied to another browser (or replayed by a script without the
  // device id) does not match the device it was issued to: refuse it and kill
  // the session, since the token has evidently leaked.
  const deviceId = String(req.headers["x-device-id"] || "").slice(0, 100);
  if (session.deviceId && session.deviceId !== deviceId) {
    await Session.updateOne(
      { _id: session._id },
      { $set: { revokedAt: new Date(), revokedReason: "device_mismatch" } }
    );
    throw new AuthError("Session used from another device. Please log in again", "SESSION_REVOKED");
  }

  const userDoc = await User.findById(decoded.id).select("-password");
  if (!userDoc) throw new AuthError("Account not found", "SESSION_REVOKED");

  if (now - session.lastActiveAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
    Session.updateOne({ _id: session._id }, { $set: { lastActiveAt: new Date() } }).catch(
      () => {}
    );
  }
  return { session, userDoc };
}

const attach = (req, { session, userDoc }) => {
  req.userid = String(userDoc._id);
  req.user = userDoc;
  req.sessionId = String(session._id);
  req.isAdmin = isAdminUser(userDoc);
};

const auth = async (req, res, next) => {
  try {
    attach(req, await resolveSession(req));
    next();
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(401).json({ message: err.message, code: err.code });
    }
    console.error("auth middleware error:", err);
    return res.status(500).json({ message: "Authentication failed" });
  }
};

export const optionalAuth = async (req, res, next) => {
  req.userid = null;
  if (req.headers.authorization) {
    try {
      attach(req, await resolveSession(req));
    } catch {
      req.userid = null;
      req.user = null;
    }
  }
  next();
};

export const requireAdmin = (req, res, next) => {
  if (!req.isAdmin) {
    return res.status(403).json({ message: "Administrator access required" });
  }
  next();
};

export const isSuspended = (userDoc) =>
  Boolean(userDoc?.suspendedUntil && new Date(userDoc.suspendedUntil) > new Date());

/** Block content-creating actions while an account is suspended. */
export const requireActive = (req, res, next) => {
  if (isSuspended(req.user)) {
    return res.status(403).json({
      message: `Your account is suspended until ${new Date(
        req.user.suspendedUntil
      ).toLocaleString()}${req.user.suspensionReason ? `: ${req.user.suspensionReason}` : ""}.`,
      code: "ACCOUNT_SUSPENDED",
      suspendedUntil: req.user.suspendedUntil,
    });
  }
  next();
};

export const requirePrivilege = (key) => (req, res, next) => {
  if (!hasPrivilege(req.user, key)) {
    const p = PRIVILEGES[key];
    return res.status(403).json({
      message: `You need ${p.min} reputation to ${p.label.toLowerCase()}. You have ${
        req.user?.reputation || 0
      }.`,
      code: "PRIVILEGE_REQUIRED",
      required: p.min,
      have: req.user?.reputation || 0,
    });
  }
  next();
};

export default auth;
