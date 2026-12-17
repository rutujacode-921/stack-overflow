import mongoose from "mongoose";

const questionschema = mongoose.Schema(
  {
    questiontitle: { type: String, required: true },
    questionbody: { type: String, required: true },
    questiontags: { type: [String], required: true },
    noofanswer: { type: Number, default: 0 },
    upvote: { type: [String], default: [] },
    downvote: { type: [String], default: [] },
    userposted: { type: String },
    userid: { type: String },
    askedon: { type: Date, default: Date.now },
    answer: [
      {
        answerbody: String,
        useranswered: String,
        userid: String,
        answeredon: { type: Date, default: Date.now },
        upvote: { type: [String], default: [] },
        downvote: { type: [String], default: [] },
        accepted: { type: Boolean, default: false },
        // One-time +5 bonus once the answer reaches 5 upvotes.
        upvoteBonusAwarded: { type: Boolean, default: false },
      },
    ],
    // One-time +2 bonus once the question reaches 10 upvotes.
    upvoteBonusAwarded: { type: Boolean, default: false },
    closeVotes: { type: [String], default: [] },
    closed: { type: Boolean, default: false },
    closedAt: { type: Date, default: null },
  },
  { timestamp: true }
);
export default mongoose.model("question", questionschema);
