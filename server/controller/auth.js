import crypto from "node:crypto";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import { sendPasswordResetEmail } from "../services/emailService.js";
import jwt from "jsonwebtoken";
import { getEffectivePlan, getEffectivePlanId } from "../config/plans.js";
import user from "../models/auth.js";

function toPublicUser(doc) {
  const obj = doc.toObject ? doc.toObject() : { ...doc };
  delete obj.password;
  delete obj.lastPasswordResetRequestAt;
  const plan = getEffectivePlan(obj);
  obj.effectivePlanId = plan.id;
  obj.profileVisibility = plan.profileVisibility;
  return obj;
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
      return res.status(400).json({ message: "All fields are required" });
    }
    if (phone && (phone.length < 10 || phone.length > 15)) {
      return res.status(400).json({ message: "Enter a valid phone number (10 to 15 digits)" });
    }
    const exisitinguser = await user.findOne({ email });
    if (exisitinguser) {
      return res.status(400).json({ message: "User already exists" });
    }
    if (phone && (await user.exists({ phone }))) {
      return res.status(400).json({ message: "Phone number is already registered" });
    }
    const hashpassword = await bcrypt.hash(password, 12);
    const newuser = await user.create({
      name,
      email,
      phone,
      password: hashpassword,
    });
    const token = jwt.sign(
      { email: newuser.email, id: newuser._id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    return res.status(200).json({ data: toPublicUser(newuser), token });
  } catch (error) {
    console.error("Signup error:", error);
    return res.status(500).json({ message: "Something went wrong during signup" });
  }
};

export const Login = async (req, res) => {
  const { email, password } = req.body;
  try {
    const exisitinguser = await user.findOne({ email });
    if (!exisitinguser) {
      return res.status(404).json({ message: "User does not exist" });
    }

    const ispasswordcrct = await bcrypt.compare(
      password,
      exisitinguser.password
    );
    if (!ispasswordcrct) {
      return res.status(400).json({ message: "Invalid password" });
    }
    const token = jwt.sign(
      { email: exisitinguser.email, id: exisitinguser._id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    return res.status(200).json({ data: toPublicUser(exisitinguser), token });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ message: "Something went wrong during login" });
  }
};

export const forgotPassword = async (req, res) => {
  const identifier = String(req.body?.identifier || "").trim();
  if (!identifier) {
    return res.status(400).json({ message: "Enter your registered email or phone number" });
  }
  try {
    const isEmail = identifier.includes("@");
    const phone = normalizePhone(identifier);
    if (!isEmail && phone.length < 10) {
      return res.status(400).json({ message: "Enter a valid email address or phone number" });
    }
    const account = await user.findOne(isEmail ? { email: identifier } : { phone });
    if (!account) {
      return res.status(404).json({
        message: `No account found with that ${isEmail ? "email address" : "phone number"}`,
      });
    }

    const now = new Date();
    if (
      account.lastPasswordResetRequestAt &&
      isSameCalendarDay(new Date(account.lastPasswordResetRequestAt), now)
    ) {
      return res.status(429).json({
        message: "You can use this option only one time per day.",
      });
    }

    const newPassword = generateLetterPassword();
    account.password = await bcrypt.hash(newPassword, 12);
    account.lastPasswordResetRequestAt = now;
    await account.save();

    const { emailStatus, emailPreviewUrl } = await sendPasswordResetEmail({
      user: account,
      newPassword,
    });

    const [local, domain] = account.email.split("@");
    const maskedEmail = `${local.slice(0, 2)}${"*".repeat(Math.max(local.length - 2, 1))}@${domain}`;

    return res.status(200).json({
      message: `A new password has been sent to ${maskedEmail}.`,
      emailStatus,
      // Only set when no real SMTP is configured (Ethereal test inbox), for local testing.
      emailPreviewUrl,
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
      .map(toPublicUser)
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
    return res.status(403).json({ message: "You can only edit your own profile" });
  }
  try {
    const updated = await user
      .findByIdAndUpdate(
        _id,
        { $set: { name: name, about: about, tags: tags } },
        { new: true }
      )
      .select("-password");
    return res.status(200).json({ data: toPublicUser(updated) });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ message: "Failed to update profile" });
  }
};

export { getEffectivePlanId };
