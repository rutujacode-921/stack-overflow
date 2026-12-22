import express from "express";
import {
  dismissReports,
  getLoginActivity,
  listReports,
  listUsers,
  removeAnswer,
  removePost,
  removeQuestion,
  listSupportTickets,
  suspendUser,
  updateSupportTicket,
  unsuspendUser,
} from "../controller/admin.js";
import auth, { requireAdmin } from "../middleware/auth.js";

const router = express.Router();
router.use(auth, requireAdmin);

router.get("/reports", listReports);
router.post("/reports/:postId/dismiss", dismissReports);
router.post("/posts/:postId/remove", removePost);
router.post("/questions/:questionId/remove", removeQuestion);
router.post("/questions/:questionId/answers/:answerId/remove", removeAnswer);

router.get("/users", listUsers);
router.post("/users/:userId/suspend", suspendUser);
router.post("/users/:userId/unsuspend", unsuspendUser);

router.get("/login-activity", getLoginActivity);

router.get("/support", listSupportTickets);
router.patch("/support/:ticketId", updateSupportTicket);
export default router;
