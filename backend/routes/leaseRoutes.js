// routes/leaseRoutes.js
import { Router } from "express";
import {
  listLeases,
  getLease,
  createLease,
  updateLease,
  terminateLease,
  renewLease,
} from "../controllers/leaseController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.get("/", listLeases);
router.get("/:id", getLease);
router.post("/", requireRole("LANDLORD"), createLease);
router.patch("/:id", requireRole("LANDLORD"), updateLease);
router.patch("/:id/terminate", requireRole("LANDLORD"), terminateLease);
router.post("/:id/renew", requireRole("LANDLORD"), renewLease);

export default router;
