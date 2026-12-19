// routes/rentChargeRoutes.js
import { Router } from "express";
import {
  listCharges,
  getCharge,
  listChargesByLease,
  createCharge,
  deleteCharge,
} from "../controllers/rentChargeController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

// Static paths first — must come before /:id
router.get("/leases/:leaseId", listChargesByLease);

router.get("/", listCharges);
router.get("/:id", getCharge);
router.post("/", requireRole("LANDLORD"), createCharge);
router.delete("/:id", requireRole("LANDLORD"), deleteCharge);

export default router;
