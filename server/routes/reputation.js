import express from "express";
import { getReputation, getTransfers, transferReputation } from "../controller/reputation.js";
import auth, { requireActive } from "../middleware/auth.js";

const router = express.Router();
router.get("/transfers", auth, getTransfers);
router.post("/transfer", auth, requireActive, transferReputation);
router.get("/:userId", getReputation);
export default router;
