import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
    required: true,
    index: true,
  },
  plan: {
    type: String,
    enum: ["bronze", "silver", "gold"],
    required: true,
  },
  planName: { type: String, required: true },
  amount: { type: Number, required: true },
  currency: { type: String, default: "INR" },
  gateway: {
    type: String,
    enum: ["razorpay", "razorpay_test"],
    default: "razorpay",
  },
  orderId: { type: String, required: true, unique: true },
  paymentId: { type: String, default: null },
  signature: { type: String, default: null },
  status: {
    type: String,
    enum: ["created", "paid", "failed"],
    default: "created",
  },
  invoiceNumber: { type: String, unique: true, sparse: true },
  billingDetails: {
    fullName: { type: String, default: "" },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    city: { type: String, default: "" },
    state: { type: String, default: "" },
    postalCode: { type: String, default: "" },
    country: { type: String, default: "India" },
    gstin: { type: String, default: "" },
  },
  periodStart: { type: Date },
  periodEnd: { type: Date },
  paidAt: { type: Date },
  emailStatus: {
    type: String,
    enum: ["pending", "sent", "preview", "failed"],
    default: "pending",
  },
  emailPreviewUrl: { type: String, default: null },
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("payment", paymentSchema);
