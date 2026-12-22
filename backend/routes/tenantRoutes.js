// routes/tenantRoutes.js
import { Router } from "express";
import {
  invite,
  resendInvitation,
  listTenants,
  assignTenantUnit,
} from "../controllers/tenantController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();
router.use(requireRole("LANDLORD"));

router.get("/", listTenants);
router.post("/invite", invite);
router.post("/:id/resend-invite", resendInvitation);
router.patch("/:id/assign-unit", assignTenantUnit);

export default router;
