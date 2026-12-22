import mongoose from "mongoose";
import User from "../models/auth.js";
import { ReputationEvent, ReputationTransfer } from "../models/reputation.js";
import { notify } from "../services/notify.js";
import {
  applyReputation,
  listPrivileges,
  REPUTATION_RULES,
  TRANSFER_RULES,
} from "../services/reputation.js";

const isId = (v) => mongoose.Types.ObjectId.isValid(String(v || "")) && /^[a-f\d]{24}$/i.test(String(v));

/** Calendar-day key used for the daily transfer allowance (server local time). */
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Public: reputation summary, unlocked privileges and the full point-by-point history. */
export const getReputation = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isId(userId)) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });
    const target = await User.findById(userId).select("name reputation role email");
    if (!target) return res.status(404).json({ message: "User not found", code: "NOT_FOUND" });

    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const filter = { userId };
    if (isId(req.query.before)) filter._id = { $lt: req.query.before };
    const rows = await ReputationEvent.find(filter).sort({ _id: -1 }).limit(limit + 1).lean();
    const hasMore = rows.length > limit;

    const totals = await ReputationEvent.aggregate([
      { $match: { userId: new mongoose.Types.ObjectId(userId) } },
      {
        $group: {
          _id: null,
          earned: { $sum: { $cond: [{ $gt: ["$delta", 0] }, "$delta", 0] } },
          lost: { $sum: { $cond: [{ $lt: ["$delta", 0] }, "$delta", 0] } },
        },
      },
    ]);

    return res.status(200).json({
      userId,
      name: target.name,
      reputation: target.reputation || 0,
      totals: { earned: totals[0]?.earned || 0, lost: totals[0]?.lost || 0 },
      privileges: listPrivileges(target),
      rules: REPUTATION_RULES,
      history: rows.slice(0, limit).map((r) => ({
        _id: r._id,
        delta: r.delta,
        balanceAfter: r.balanceAfter,
        type: r.type,
        reason: r.reason,
        refType: r.refType,
        refId: r.refId,
        createdAt: r.createdAt,
      })),
      nextBefore: hasMore ? rows[limit - 1]._id : null,
    });
  } catch (err) {
    console.error("getReputation error:", err);
    return res.status(500).json({ message: "Failed to load reputation" });
  }
};

/** Own transfer history (sent and received) plus today's remaining allowance. */
export const getTransfers = async (req, res) => {
  try {
    const me = req.user;
    const transfers = await ReputationTransfer.find({
      $or: [{ senderId: me._id }, { receiverId: me._id }],
    })
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();
    const sentToday = me.transferDay === todayKey() ? me.transferredToday : 0;
    return res.status(200).json({
      rules: TRANSFER_RULES,
      balance: me.reputation || 0,
      sentToday,
      remainingToday: Math.max(TRANSFER_RULES.maxPerDay - sentToday, 0),
      eligible: (me.reputation || 0) > TRANSFER_RULES.minBalanceExclusive,
      transfers: transfers.map((t) => ({
        ...t,
        direction: String(t.senderId) === String(me._id) ? "sent" : "received",
      })),
    });
  } catch (err) {
    console.error("getTransfers error:", err);
    return res.status(500).json({ message: "Failed to load transfers" });
  }
};

/**
 * Transfer reputation. The balance check, the per-transaction cap and the
 * daily cap are enforced in one atomic conditional update on the sender, so
 * parallel requests cannot overspend.
 */
export const transferReputation = async (req, res) => {
  try {
    const amount = Number(req.body?.amount);
    const reason = String(req.body?.reason || "").trim();
    const receiverId = String(req.body?.receiverId || "");
    const { minBalanceExclusive, maxPerTransaction, maxPerDay } = TRANSFER_RULES;

    if (!Number.isInteger(amount) || amount < 1) {
      return res.status(400).json({ message: "Amount must be a whole number of at least 1", code: "TRANSFER_INVALID" });
    }
    if (amount > maxPerTransaction) {
      return res.status(400).json({
        message: `You can transfer at most ${maxPerTransaction} points per transaction`,
        code: "TRANSFER_MAX_PER_TX",
        max: maxPerTransaction,
      });
    }
    if (reason.length < 3 || reason.length > 200) {
      return res.status(400).json({ message: "Give a reason between 3 and 200 characters", code: "TRANSFER_INVALID" });
    }
    if (!isId(receiverId)) return res.status(400).json({ message: "Choose who receives the points", code: "TRANSFER_INVALID" });
    if (receiverId === String(req.user._id)) {
      return res.status(400).json({ message: "You cannot transfer reputation to yourself", code: "TRANSFER_SELF" });
    }
    const receiver = await User.findById(receiverId).select("name");
    if (!receiver) return res.status(404).json({ message: "Receiving user not found", code: "NOT_FOUND" });

    const day = todayKey();
    const sender = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        reputation: { $gt: minBalanceExclusive, $gte: amount },
        $or: [{ transferDay: { $ne: day } }, { transferredToday: { $lte: maxPerDay - amount } }],
      },
      [
        {
          $set: {
            reputation: { $subtract: ["$reputation", amount] },
            transferredToday: {
              $cond: [{ $eq: ["$transferDay", day] }, { $add: ["$transferredToday", amount] }, amount],
            },
            transferDay: day,
          },
        },
      ],
      { new: true }
    );

    if (!sender) {
      const current = await User.findById(req.user._id).select("reputation transferDay transferredToday");
      const rep = current?.reputation || 0;
      const used = current?.transferDay === day ? current.transferredToday : 0;
      let message = "Transfer could not be completed";
      let code = "TRANSFER_INVALID";
      const remaining = Math.max(maxPerDay - used, 0);
      if (rep <= minBalanceExclusive) {
        message = `You need more than ${minBalanceExclusive} reputation to transfer points (you have ${rep})`;
        code = "TRANSFER_MIN_BALANCE";
      } else if (amount > rep) {
        message = `You only have ${rep} reputation`;
        code = "TRANSFER_INSUFFICIENT";
      } else if (used + amount > maxPerDay) {
        message = `Daily limit is ${maxPerDay} points. You can still send ${remaining} today`;
        code = "TRANSFER_DAILY_LIMIT";
      }
      return res
        .status(400)
        .json({ message, code, min: minBalanceExclusive, have: rep, max: maxPerDay, remaining });
    }

    const transfer = await ReputationTransfer.create({
      senderId: sender._id,
      senderName: sender.name,
      receiverId: receiver._id,
      receiverName: receiver.name,
      amount,
      reason,
    });

    const credited = await applyReputation(receiver._id, "transfer_received", {
      delta: amount,
      reason: `Received from ${sender.name}: ${reason}`,
      refType: "transfer",
      refId: transfer._id,
      actorId: sender._id,
    });
    if (credited === null) {
      // Receiver vanished mid-transfer: refund the sender.
      await User.updateOne(
        { _id: sender._id },
        { $inc: { reputation: amount, transferredToday: -amount } }
      );
      await ReputationTransfer.deleteOne({ _id: transfer._id });
      return res.status(404).json({ message: "Receiving user not found", code: "NOT_FOUND" });
    }

    // The sender's balance already changed atomically above; just log it.
    await ReputationEvent.create({
      userId: sender._id,
      delta: -amount,
      balanceAfter: sender.reputation,
      type: "transfer_sent",
      reason: `Sent to ${receiver.name}: ${reason}`,
      refType: "transfer",
      refId: String(transfer._id),
      actorId: sender._id,
    });

    notify({
      recipientId: receiver._id,
      actor: sender,
      type: "reputation_transfer",
      preview: `${amount} points: ${reason}`,
    });

    return res.status(201).json({
      message: `Sent ${amount} reputation to ${receiver.name}`,
      transfer,
      balance: sender.reputation,
      remainingToday: Math.max(maxPerDay - sender.transferredToday, 0),
    });
  } catch (err) {
    console.error("transferReputation error:", err);
    return res.status(500).json({ message: "Transfer failed" });
  }
};
