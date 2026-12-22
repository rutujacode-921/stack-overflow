import express from "express";
import auth from "../middleware/auth.js";
import {
  cancelSubscription,
  createOrder,
  downloadInvoice,
  getMySubscription,
  getPlans,
  razorpayWebhook,
  updateBillingDetails,
  verifyPayment,
} from "../controller/subscription.js";

const router = express.Router();

router.get("/plans", getPlans);
// Called by Razorpay, not the browser: authenticated by its HMAC signature.
router.post("/webhook", razorpayWebhook);
router.get("/me", auth, getMySubscription);
router.patch("/billing", auth, updateBillingDetails);
router.post("/create-order", auth, createOrder);
router.post("/verify-payment", auth, verifyPayment);
router.post("/cancel", auth, cancelSubscription);
router.get("/invoice/:invoiceId", auth, downloadInvoice);

export default router;
