import mongoose from "mongoose";

const communityPostSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "user",
    required: true,
  },
  authorName: { type: String, required: true },
  authorPlan: { type: String, default: "gold" },
  title: { type: String, required: true },
  content: { type: String, required: true },
  category: {
    type: String,
    enum: ["Architecture", "AMA", "Code Review", "Showcase"],
    default: "Architecture",
  },
  likes: { type: [String], default: [] },
  replies: [
    {
      userId: String,
      authorName: String,
      body: String,
      createdAt: { type: Date, default: Date.now },
    },
  ],
  createdAt: { type: Date, default: Date.now },
});

export default mongoose.model("communityPost", communityPostSchema);
