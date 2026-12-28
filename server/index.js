import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import mongoose from "mongoose";
import userroutes from "./routes/auth.js";
import questionroute from "./routes/question.js";
import answerroutes from "./routes/answer.js";
import subscriptionroutes from "./routes/subscription.js";
import featureroutes from "./routes/features.js";
import feedroutes from "./routes/feed.js";
import notificationroutes from "./routes/notifications.js";
import reputationroutes from "./routes/reputation.js";
import adminroutes from "./routes/admin.js";
import { serveFeedImage, UPLOAD_DIR } from "./controller/feed.js";
const app = express();
dotenv.config();
// Honour X-Forwarded-For only when deployed behind a known proxy.
if (process.env.TRUST_PROXY) app.set("trust proxy", process.env.TRUST_PROXY);
app.use(
  express.json({
    limit: "30mb",
    // Keep the exact bytes of webhook calls: their signature is computed over them.
    verify: (req, res, buf) => {
      if (req.originalUrl.startsWith("/subscription/webhook")) req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ limit: "30mb", extended: true }));
app.use(cors());
// Uploaded feed images: immutable random file names, never sniffed as HTML/JS.
app.use(
  "/uploads/feed",
  express.static(UPLOAD_DIR, {
    maxAge: "30d",
    immutable: true,
    // Not on disk (the usual case now) → look in MongoDB below.
    fallthrough: true,
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'");
      res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
    },
  })
);
app.get("/uploads/feed/:name", serveFeedImage);
app.get("/", (req, res) => {
  res.send("Stackoverflow clone is running perfect");
});
app.use("/user", userroutes);
app.use("/question", questionroute);
app.use("/answer", answerroutes);
app.use("/subscription", subscriptionroutes);
app.use("/features", featureroutes);
app.use("/feed", feedroutes);
app.use("/notifications", notificationroutes);
app.use("/reputation", reputationroutes);
app.use("/admin", adminroutes);
const PORT = process.env.PORT || 5000;
const databaseurl = process.env.MONGODB_URL;

mongoose
  .connect(databaseurl)
  .then(() => {
    console.log("✅ Connected to MongoDB");
    app.listen(PORT, () => {
      console.log(`🚀 Server running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("❌ MongoDB connection error:", err.message);
  });
