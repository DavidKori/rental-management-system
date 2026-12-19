// routes/paymentRoutes.js
import { Router } from "express";
import {
  listPayments,
  getPayment,
  createPayment,
  allocatePayment,
  reversePayment,
  getLeaseBalance,
} from "../controllers/paymentController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.get("/", listPayments);
router.get("/leases/:leaseId/balance", getLeaseBalance);
router.get("/:id", getPayment);
router.post("/", requireRole("LANDLORD"), createPayment);
router.post("/:id/allocate", requireRole("LANDLORD"), allocatePayment);
router.post("/:id/reverse", requireRole("LANDLORD"), reversePayment);

export default router;
