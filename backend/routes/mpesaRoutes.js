import { Router } from "express";
import {
  initiateStkPush,
  mpesaCallback,
  getMpesaStatus,
} from "../controllers/mpesaController.js";
import { protect } from "../middlewares/authMiddleware.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();
router.post("/stkpush", protect, requireRole("TENANT"), initiateStkPush);
router.post("/callback/:token", mpesaCallback);
router.get("/status/:paymentId", protect, getMpesaStatus);
export default router;
