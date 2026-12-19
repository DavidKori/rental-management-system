// routes/auditRoutes.js
import { Router } from "express";
import {
  listAuditLogs,
  getAuditLog,
  getAuditSummary,
} from "../controllers/auditController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

// All routes landlord-only — tenants must never see audit logs
router.use(requireRole("LANDLORD"));

// Static paths first
router.get("/summary", getAuditSummary);

router.get("/", listAuditLogs);
router.get("/:id", getAuditLog);

export default router;
