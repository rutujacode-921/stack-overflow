import mongoose from "mongoose";

/**
 * Feed images stored in MongoDB, so they survive restarts on hosts whose disk is
 * temporary (e.g. Render's free plan). Each image is at most 3 MB, well under
 * MongoDB's 16 MB document limit.
 */
const feedImageSchema = mongoose.Schema(
  {
    name: { type: String, required: true, unique: true }, // e.g. "<32 hex>.png"
    mime: { type: String, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

export const FeedImage = mongoose.model("FeedImage", feedImageSchema);
