// routes/depositRoutes.js
import { Router } from "express";
import {
  listDeposits,
  getDeposit,
  createDeposit,
  recordTransaction,
  getDepositBalance,
  getDepositByLease,
} from "../controllers/depositController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.get("/", listDeposits);
router.get("/by-lease/:leaseId", getDepositByLease);
router.get("/:id", getDeposit);
router.get("/:id/balance", getDepositBalance);
router.post("/", requireRole("LANDLORD"), createDeposit);
router.post("/:id/transactions", requireRole("LANDLORD"), recordTransaction);

export default router;
