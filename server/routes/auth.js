import express from "express";
import {
  forgotPassword,
  getallusers,
  getMe,
  getMyLoginHistory,
  getSessions,
  getUserById,
  Login,
  logout,
  removeTrustedDevice,
  requestLanguageChange,
  resendLoginOtp,
  revokeOtherSessions,
  revokeSession,
  Signup,
  updateprofile,
  verifyLanguageChange,
  verifyLoginOtp,
} from "../controller/auth.js";
import auth, { optionalAuth } from "../middleware/auth.js";

const router = express.Router();
router.post("/signup", Signup);
router.post("/login", Login);
router.post("/login/verify-otp", verifyLoginOtp);
router.post("/login/resend-otp", resendLoginOtp);
router.post("/logout", auth, logout);
router.post("/forgot-password", forgotPassword);
router.get("/getalluser", getallusers);
router.get("/me", auth, getMe);
router.patch("/update/:id", auth, updateprofile);

router.get("/sessions", auth, getSessions);
router.delete("/sessions/:sessionId", auth, revokeSession);
router.post("/sessions/revoke-others", auth, revokeOtherSessions);
router.delete("/trusted-devices/:deviceId", auth, removeTrustedDevice);
router.get("/login-history", auth, getMyLoginHistory);

router.post("/language/request", auth, requestLanguageChange);
router.post("/language/verify", auth, verifyLanguageChange);

router.get("/profile/:id", optionalAuth, getUserById);
export default router;
