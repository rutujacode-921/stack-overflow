import crypto from "node:crypto";
import Razorpay from "razorpay";
import { PLANS, PLAN_ORDER, getEffectivePlan, getEffectivePlanId } from "../config/plans.js";
import Payment from "../models/payment.js";
import Question from "../models/question.js";
import User from "../models/auth.js";
import { toPublicUser } from "./auth.js";
import {
  buildInvoicePdfBuffer,
  generateInvoiceNumber,
} from "../services/invoiceService.js";
import { sendSubscriptionConfirmationEmail } from "../services/emailService.js";

const PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

function sanitizeUser(userDoc) {
  if (!userDoc) return null;
  return toPublicUser(userDoc, { self: true });
}

function hasLiveRazorpayKeys() {
  const keyId = process.env.RAZORPAY_KEY_ID || "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET || "";
  return (
    keyId.length > 0 &&
    keySecret.length > 0 &&
    !keyId.includes("your_") &&
    !keySecret.includes("your_")
  );
}

/**
 * The simulated checkout (no real money) is for local development only.
 * It is never available in production unless PAYMENT_TEST_MODE=true is set
 * explicitly, because it lets anyone activate a paid plan for free.
 */
export function paymentTestModeAllowed() {
  if (process.env.PAYMENT_TEST_MODE) return process.env.PAYMENT_TEST_MODE === "true";
  return process.env.NODE_ENV !== "production";
}

function getTestSecret() {
  return process.env.JWT_SECRET || "codequest_razorpay_test_secret";
}

function signTestOrder(orderId) {
  return crypto.createHmac("sha256", getTestSecret()).update(orderId).digest("hex");
}

function safeEqualHex(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  return crypto.timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
}

/**
 * Mark an order paid and activate the plan. Safe to call more than once and
 * from both the browser callback and the Razorpay webhook: only the first
 * caller that flips the order from "created" to "paid" activates it.
 * Returns { payment, userDoc, activated }.
 */
async function activatePayment(orderId, { paymentId, signature }) {
  const now = new Date();
  const claimed = await Payment.findOneAndUpdate(
    { orderId, status: { $in: ["created", "failed"] } },
    { $set: { status: "paid", paymentId, signature, paidAt: now } },
    { new: true }
  );
  if (!claimed) {
    const existing = await Payment.findOne({ orderId });
    const userDoc = existing ? await User.findById(existing.userId) : null;
    return { payment: existing, userDoc, activated: false };
  }

  const userDoc = await User.findById(claimed.userId);
  if (!userDoc) return { payment: claimed, userDoc: null, activated: false };
  const planConfig = PLANS[claimed.plan];

  // Renewing the same plan early adds 30 days on top of the time already paid
  // for; switching plans starts the new plan today.
  const currentPlanId = getEffectivePlanId(userDoc);
  const currentEnd = userDoc.subscription?.renewalDate
    ? new Date(userDoc.subscription.renewalDate)
    : null;
  const periodStart =
    currentPlanId === claimed.plan && currentEnd && currentEnd > now ? currentEnd : now;
  const periodEnd = new Date(periodStart.getTime() + PERIOD_MS);

  // Invoice numbers are unique in the collection; retry on the rare collision.
  for (let attempt = 0; ; attempt++) {
    claimed.invoiceNumber = generateInvoiceNumber();
    claimed.periodStart = periodStart;
    claimed.periodEnd = periodEnd;
    try {
      await claimed.save();
      break;
    } catch (err) {
      if (err?.code !== 11000 || attempt >= 4) throw err;
    }
  }

  userDoc.subscription = {
    plan: claimed.plan,
    status: "active",
    startDate:
      currentPlanId === claimed.plan && userDoc.subscription?.startDate
        ? userDoc.subscription.startDate
        : now,
    renewalDate: periodEnd,
    cancelledAt: null,
    lastPaymentId: paymentId,
    lastInvoiceNumber: claimed.invoiceNumber,
  };
  await userDoc.save();

  try {
    const pdfBuffer = await buildInvoicePdfBuffer({ payment: claimed, user: userDoc, planConfig });
    const { emailStatus, emailPreviewUrl } = await sendSubscriptionConfirmationEmail({
      user: userDoc,
      payment: claimed,
      planConfig,
      pdfBuffer,
    });
    claimed.emailStatus = emailStatus;
    claimed.emailPreviewUrl = emailPreviewUrl;
  } catch (err) {
    console.error("subscription email error:", err.message);
    claimed.emailStatus = "failed";
  }
  await claimed.save();
  return { payment: claimed, userDoc, activated: true };
}

export const getPlans = (req, res) => {
  const ordered = PLAN_ORDER.map((id) => PLANS[id]);
  return res.status(200).json({ plans: ordered });
};

export const getMySubscription = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid).select("-password");
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
    }

    const effectivePlan = getEffectivePlan(userDoc);
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const usedToday = await Question.countDocuments({
      userid: String(userDoc._id),
      askedon: { $gte: startOfDay },
    });

    const payments = await Payment.find({
      userId: userDoc._id,
      status: "paid",
    })
      .select("-signature")
      .sort({ paidAt: -1 });

    return res.status(200).json({
      subscription: userDoc.subscription,
      effectivePlan,
      dailyUsage: {
        usedToday,
        limit: effectivePlan.dailyQuestionLimit,
      },
      bookmarkUsage: {
        count: (userDoc.bookmarks || []).length,
        limit: effectivePlan.bookmarkLimit,
      },
      billingDetails: userDoc.billingDetails || {},
      payments,
      user: sanitizeUser(userDoc),
    });
  } catch (error) {
    console.error("getMySubscription error:", error);
    return res.status(500).json({ message: "Failed to load subscription details" });
  }
};

export const updateBillingDetails = async (req, res) => {
  try {
    const { billingDetails } = req.body;
    if (!billingDetails || typeof billingDetails !== "object") {
      return res.status(400).json({ message: "Billing details are required" });
    }

    const clean = (v, max = 200) => String(v || "").trim().slice(0, max);
    const updated = await User.findByIdAndUpdate(
      req.userid,
      {
        $set: {
          billingDetails: {
            fullName: clean(billingDetails.fullName, 100),
            email: clean(billingDetails.email, 200),
            phone: clean(billingDetails.phone, 20),
            address: clean(billingDetails.address, 300),
            city: clean(billingDetails.city, 100),
            state: clean(billingDetails.state, 100),
            postalCode: clean(billingDetails.postalCode, 20),
            country: clean(billingDetails.country, 100) || "India",
            gstin: clean(billingDetails.gstin, 20),
          },
        },
      },
      { new: true }
    ).select("-password");

    if (!updated) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.status(200).json({
      message: "Billing details saved",
      billingDetails: updated.billingDetails,
      user: sanitizeUser(updated),
    });
  } catch (error) {
    console.error("updateBillingDetails error:", error);
    return res.status(500).json({ message: "Failed to update billing details" });
  }
};

export const createOrder = async (req, res) => {
  try {
    const { planId, billingDetails } = req.body;
    const plan = PLANS[planId];
    if (!plan || plan.id === "free") {
      return res.status(400).json({ message: "Select a valid paid plan (bronze, silver, or gold)" });
    }

    const liveKeys = hasLiveRazorpayKeys();
    if (!liveKeys && !paymentTestModeAllowed()) {
      return res.status(503).json({
        message: "Online payments are not available right now. Please try again later.",
        code: "PAYMENTS_UNAVAILABLE",
      });
    }

    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
    }

    const pick = (field, fallback = "") =>
      String(billingDetails?.[field] || userDoc.billingDetails?.[field] || fallback)
        .trim()
        .slice(0, 300);
    const mergedBilling = {
      fullName: pick("fullName", userDoc.name),
      email: pick("email", userDoc.email),
      phone: pick("phone"),
      address: pick("address"),
      city: pick("city"),
      state: pick("state"),
      postalCode: pick("postalCode"),
      country: pick("country", "India"),
      gstin: pick("gstin"),
    };

    userDoc.billingDetails = mergedBilling;
    await userDoc.save();

    let orderId;
    let gateway;
    let testCheckoutToken = null;

    if (liveKeys) {
      const razorpay = new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
      });
      const rzpOrder = await razorpay.orders.create({
        amount: plan.amountPaise,
        currency: "INR",
        receipt: `rcpt_${Date.now()}_${String(userDoc._id).slice(-6)}`,
        notes: {
          userId: String(userDoc._id),
          planId: plan.id,
        },
      });
      orderId = rzpOrder.id;
      gateway = "razorpay";
    } else {
      orderId = `order_test_${crypto.randomBytes(8).toString("hex")}`;
      gateway = "razorpay_test";
      testCheckoutToken = signTestOrder(orderId);
    }

    await Payment.create({
      userId: userDoc._id,
      plan: plan.id,
      planName: plan.name,
      amount: plan.priceInr,
      currency: "INR",
      gateway,
      orderId,
      status: "created",
      billingDetails: mergedBilling,
    });

    return res.status(200).json({
      orderId,
      amount: plan.amountPaise,
      amountInr: plan.priceInr,
      currency: "INR",
      keyId: liveKeys ? process.env.RAZORPAY_KEY_ID : "rzp_test_demo",
      gateway,
      testCheckoutToken,
      plan,
      prefill: {
        name: mergedBilling.fullName,
        email: mergedBilling.email,
        contact: mergedBilling.phone,
      },
    });
  } catch (error) {
    console.error("createOrder error:", error);
    return res.status(500).json({ message: "Failed to initiate checkout order" });
  }
};

export const verifyPayment = async (req, res) => {
  try {
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
      testCheckoutToken,
    } = req.body;

    if (!razorpay_order_id) {
      return res.status(400).json({ message: "Order ID is required" });
    }

    const payment = await Payment.findOne({
      orderId: razorpay_order_id,
      userId: req.userid,
    });
    if (!payment) {
      return res.status(404).json({ message: "Order not found" });
    }

    let resolvedPaymentId = razorpay_payment_id;
    let resolvedSignature = razorpay_signature;

    if (payment.status !== "paid") {
      if (payment.gateway === "razorpay") {
        if (!razorpay_payment_id || !razorpay_signature) {
          return res.status(400).json({ message: "Missing Razorpay payment signature" });
        }
        const expected = crypto
          .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest("hex");
        if (!safeEqualHex(expected, razorpay_signature)) {
          await Payment.updateOne({ _id: payment._id, status: "created" }, { $set: { status: "failed" } });
          return res.status(400).json({ message: "Invalid payment signature", code: "PAYMENT_INVALID" });
        }
      } else {
        if (!paymentTestModeAllowed()) {
          return res.status(503).json({
            message: "Online payments are not available right now. Please try again later.",
            code: "PAYMENTS_UNAVAILABLE",
          });
        }
        const expectedToken = signTestOrder(razorpay_order_id);
        if (!safeEqualHex(expectedToken, testCheckoutToken || "")) {
          await Payment.updateOne({ _id: payment._id, status: "created" }, { $set: { status: "failed" } });
          return res.status(400).json({ message: "Invalid test checkout token", code: "PAYMENT_INVALID" });
        }
        resolvedPaymentId = `pay_test_${crypto.randomBytes(7).toString("hex")}`;
        resolvedSignature = expectedToken;
      }
    }

    const { payment: done, userDoc, activated } = await activatePayment(razorpay_order_id, {
      paymentId: resolvedPaymentId,
      signature: resolvedSignature,
    });
    const planConfig = PLANS[done.plan];
    const publicPayment = done.toObject();
    delete publicPayment.signature;

    return res.status(200).json({
      message: activated
        ? `${planConfig.name} Plan activated! Invoice ${done.invoiceNumber} generated.`
        : "Subscription already activated",
      code: activated ? "PLAN_ACTIVATED" : "PLAN_ALREADY_ACTIVE",
      planId: planConfig.id,
      invoiceNumber: done.invoiceNumber,
      subscription: userDoc?.subscription,
      effectivePlan: planConfig,
      payment: publicPayment,
      user: sanitizeUser(userDoc),
    });
  } catch (error) {
    console.error("verifyPayment error:", error);
    return res.status(500).json({ message: "Payment verification failed" });
  }
};

/**
 * Razorpay webhook (order.paid / payment.captured / payment.failed).
 * Activates the plan even when the buyer closes the tab before the browser
 * callback reaches us. Configure the URL <server>/subscription/webhook and the
 * secret RAZORPAY_WEBHOOK_SECRET in the Razorpay dashboard.
 */
export const razorpayWebhook = async (req, res) => {
  try {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET || "";
    const signature = String(req.headers["x-razorpay-signature"] || "");
    if (!secret || !req.rawBody) {
      return res.status(503).json({ message: "Webhook not configured" });
    }
    const expected = crypto.createHmac("sha256", secret).update(req.rawBody).digest("hex");
    if (!safeEqualHex(expected, signature)) {
      return res.status(400).json({ message: "Invalid webhook signature" });
    }

    const event = req.body?.event;
    const paymentEntity = req.body?.payload?.payment?.entity || {};
    const orderId = req.body?.payload?.order?.entity?.id || paymentEntity.order_id;
    if (!orderId) return res.status(200).json({ ok: true });

    const payment = await Payment.findOne({ orderId, gateway: "razorpay" });
    if (!payment) return res.status(200).json({ ok: true });

    if (event === "payment.failed") {
      await Payment.updateOne({ _id: payment._id, status: "created" }, { $set: { status: "failed" } });
      return res.status(200).json({ ok: true });
    }

    if (event === "order.paid" || event === "payment.captured") {
      const expectedPaise = PLANS[payment.plan]?.amountPaise;
      if (paymentEntity.amount !== undefined && Number(paymentEntity.amount) !== expectedPaise) {
        console.error(`webhook: amount mismatch on ${orderId}`);
        return res.status(200).json({ ok: true });
      }
      await activatePayment(orderId, { paymentId: paymentEntity.id || null, signature: "webhook" });
    }
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error("razorpayWebhook error:", error);
    // A 5xx makes Razorpay retry later.
    return res.status(500).json({ message: "Webhook processing failed" });
  }
};

/** Stop renewing: the paid plan keeps working until its renewal date. */
export const cancelSubscription = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
    }
    const sub = userDoc.subscription;
    if (!sub || sub.status !== "active" || getEffectivePlanId(userDoc) === "free") {
      return res.status(400).json({ message: "You have no active paid plan to cancel", code: "NO_ACTIVE_PLAN" });
    }

    sub.status = "cancelled";
    sub.cancelledAt = new Date();
    await userDoc.save();

    return res.status(200).json({
      message: `Subscription cancelled. You keep ${PLANS[sub.plan].name} until ${new Date(
        sub.renewalDate
      ).toDateString()}.`,
      code: "CANCELLED_UNTIL",
      planId: sub.plan,
      until: sub.renewalDate,
      subscription: userDoc.subscription,
      effectivePlan: getEffectivePlan(userDoc),
      user: sanitizeUser(userDoc),
    });
  } catch (error) {
    console.error("cancelSubscription error:", error);
    return res.status(500).json({ message: "Failed to cancel subscription" });
  }
};

export const downloadInvoice = async (req, res) => {
  try {
    const { invoiceId } = req.params;
    const payment = await Payment.findOne({
      userId: req.userid,
      status: "paid",
      $or: [{ invoiceNumber: String(invoiceId) }, { orderId: String(invoiceId) }],
    });

    if (!payment) {
      return res.status(404).json({ message: "Invoice not found" });
    }

    const userDoc = await User.findById(req.userid).select("-password");
    const planConfig = PLANS[payment.plan];
    const pdfBuffer = await buildInvoicePdfBuffer({
      payment,
      user: userDoc,
      planConfig,
    });

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="${payment.invoiceNumber}.pdf"`
    );
    return res.status(200).send(pdfBuffer);
  } catch (error) {
    console.error("downloadInvoice error:", error);
    return res.status(500).json({ message: "Failed to generate PDF invoice" });
  }
};
