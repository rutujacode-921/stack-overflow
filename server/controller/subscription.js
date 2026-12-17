import crypto from "node:crypto";
import Razorpay from "razorpay";
import { PLANS, PLAN_ORDER, getEffectivePlan } from "../config/plans.js";
import Payment from "../models/payment.js";
import Question from "../models/question.js";
import User from "../models/auth.js";
import {
  buildInvoicePdfBuffer,
  generateInvoiceNumber,
} from "../services/invoiceService.js";
import { sendSubscriptionConfirmationEmail } from "../services/emailService.js";

function sanitizeUser(userDoc) {
  if (!userDoc) return null;
  const obj = userDoc.toObject ? userDoc.toObject() : { ...userDoc };
  delete obj.password;
  return obj;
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
    }).sort({ paidAt: -1 });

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

    const updated = await User.findByIdAndUpdate(
      req.userid,
      {
        $set: {
          billingDetails: {
            fullName: billingDetails.fullName || "",
            email: billingDetails.email || "",
            phone: billingDetails.phone || "",
            address: billingDetails.address || "",
            city: billingDetails.city || "",
            state: billingDetails.state || "",
            postalCode: billingDetails.postalCode || "",
            country: billingDetails.country || "India",
            gstin: billingDetails.gstin || "",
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

    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
    }

    const mergedBilling = {
      fullName: billingDetails?.fullName || userDoc.billingDetails?.fullName || userDoc.name,
      email: billingDetails?.email || userDoc.billingDetails?.email || userDoc.email,
      phone: billingDetails?.phone || userDoc.billingDetails?.phone || "",
      address: billingDetails?.address || userDoc.billingDetails?.address || "",
      city: billingDetails?.city || userDoc.billingDetails?.city || "",
      state: billingDetails?.state || userDoc.billingDetails?.state || "",
      postalCode: billingDetails?.postalCode || userDoc.billingDetails?.postalCode || "",
      country: billingDetails?.country || userDoc.billingDetails?.country || "India",
      gstin: billingDetails?.gstin || userDoc.billingDetails?.gstin || "",
    };

    userDoc.billingDetails = mergedBilling;
    await userDoc.save();

    let orderId;
    let gateway;
    let keyId = process.env.RAZORPAY_KEY_ID || "rzp_test_demo";
    let testCheckoutToken = null;

    if (hasLiveRazorpayKeys()) {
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
      keyId,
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

    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
    }

    // Idempotent response if already verified
    if (payment.status === "paid") {
      return res.status(200).json({
        message: "Subscription already activated",
        subscription: userDoc.subscription,
        payment,
        user: sanitizeUser(userDoc),
      });
    }

    let resolvedPaymentId = razorpay_payment_id;
    let resolvedSignature = razorpay_signature;

    if (payment.gateway === "razorpay") {
      if (!razorpay_payment_id || !razorpay_signature) {
        return res.status(400).json({ message: "Missing Razorpay payment signature" });
      }
      const expected = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest("hex");
      if (!safeEqualHex(expected, razorpay_signature)) {
        payment.status = "failed";
        await payment.save();
        return res.status(400).json({ message: "Invalid payment signature" });
      }
    } else {
      const expectedToken = signTestOrder(razorpay_order_id);
      if (!safeEqualHex(expectedToken, testCheckoutToken || "")) {
        payment.status = "failed";
        await payment.save();
        return res.status(400).json({ message: "Invalid test checkout token" });
      }
      resolvedPaymentId =
        razorpay_payment_id || `pay_test_${crypto.randomBytes(7).toString("hex")}`;
      resolvedSignature = expectedToken;
    }

    const now = new Date();
    const renewalDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const invoiceNumber = generateInvoiceNumber();
    const planConfig = PLANS[payment.plan];

    payment.status = "paid";
    payment.paymentId = resolvedPaymentId;
    payment.signature = resolvedSignature;
    payment.invoiceNumber = invoiceNumber;
    payment.periodStart = now;
    payment.periodEnd = renewalDate;
    payment.paidAt = now;

    userDoc.subscription = {
      plan: payment.plan,
      status: "active",
      startDate: now,
      renewalDate,
      cancelledAt: null,
      lastPaymentId: resolvedPaymentId,
      lastInvoiceNumber: invoiceNumber,
    };
    await userDoc.save();

    const pdfBuffer = await buildInvoicePdfBuffer({
      payment,
      user: userDoc,
      planConfig,
    });
    const { emailStatus, emailPreviewUrl } =
      await sendSubscriptionConfirmationEmail({
        user: userDoc,
        payment,
        planConfig,
        pdfBuffer,
      });

    payment.emailStatus = emailStatus;
    payment.emailPreviewUrl = emailPreviewUrl;
    await payment.save();

    return res.status(200).json({
      message: `${planConfig.name} Plan activated! Invoice ${invoiceNumber} generated.`,
      subscription: userDoc.subscription,
      effectivePlan: planConfig,
      payment,
      user: sanitizeUser(userDoc),
    });
  } catch (error) {
    console.error("verifyPayment error:", error);
    return res.status(500).json({ message: "Payment verification failed" });
  }
};

export const cancelSubscription = async (req, res) => {
  try {
    const userDoc = await User.findById(req.userid);
    if (!userDoc) {
      return res.status(404).json({ message: "User not found" });
    }

    userDoc.subscription = {
      ...(userDoc.subscription?.toObject ? userDoc.subscription.toObject() : userDoc.subscription),
      plan: "free",
      status: "cancelled",
      cancelledAt: new Date(),
    };
    await userDoc.save();

    return res.status(200).json({
      message: "Subscription cancelled. Account reverted to Free plan.",
      subscription: userDoc.subscription,
      effectivePlan: PLANS.free,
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
      $or: [{ invoiceNumber: invoiceId }, { orderId: invoiceId }],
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
