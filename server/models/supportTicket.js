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
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("supportTicket", supportTicketSchema);
