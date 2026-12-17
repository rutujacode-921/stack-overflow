import mongoose from "mongoose";

const { ObjectId } = mongoose.Schema.Types;

/** Every change to a user's reputation, shown publicly on their profile. */
const reputationEventSchema = new mongoose.Schema({
  userId: { type: ObjectId, ref: "user", required: true },
  delta: { type: Number, required: true },
  balanceAfter: { type: Number, required: true },
  type: { type: String, required: true },
  reason: { type: String, required: true },
  refType: { type: String, default: "" },
  refId: { type: String, default: "" },
  actorId: { type: ObjectId, ref: "user", default: null },
  createdAt: { type: Date, default: Date.now },
});
reputationEventSchema.index({ userId: 1, createdAt: -1, _id: -1 });

/** A completed reputation transfer between two users. */
const reputationTransferSchema = new mongoose.Schema({
  senderId: { type: ObjectId, ref: "user", required: true },
  senderName: { type: String, required: true },
  receiverId: { type: ObjectId, ref: "user", required: true },
  receiverName: { type: String, required: true },
  amount: { type: Number, required: true, min: 1 },
  reason: { type: String, required: true },
  createdAt: { type: Date, default: Date.now },
});
reputationTransferSchema.index({ senderId: 1, createdAt: -1 });
reputationTransferSchema.index({ receiverId: 1, createdAt: -1 });

export const ReputationEvent = mongoose.model("reputationEvent", reputationEventSchema);
export const ReputationTransfer = mongoose.model(
  "reputationTransfer",
  reputationTransferSchema
);
