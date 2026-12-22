import mongoose from "mongoose";

const supportTicketSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
    required: true,
    index: true,
  },
  userName: { type: String, required: true },
  userEmail: { type: String, required: true },
  plan: { type: String, enum: ["silver", "gold"], required: true },
  priority: { type: String, enum: ["high", "vip"], default: "high" },
  subject: { type: String, required: true },
  message: { type: String, required: true },
  status: {
    type: String,
    enum: ["open", "in_progress", "resolved"],
    default: "open",
  },
  // Staff answer, shown to the member on their profile.
  adminReply: { type: String, default: "" },
  repliedAt: { type: Date, default: null },
  repliedBy: { type: mongoose.Schema.Types.ObjectId, ref: "user", default: null },
  createdAt: { type: Date, default: Date.now },
});
// Admin inbox order: open tickets, VIP (Gold) first, oldest first.
supportTicketSchema.index({ status: 1, priority: -1, createdAt: 1 });

export default mongoose.model("supportTicket", supportTicketSchema);
