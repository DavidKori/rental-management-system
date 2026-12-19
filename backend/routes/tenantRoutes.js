// routes/tenantRoutes.js
import { Router } from "express";
import {
  invite,
  resendInvitation,
  listTenants,
} from "../controllers/tenantController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.use(requireRole("LANDLORD")); // whole router is landlord-only

router.get("/", listTenants);
router.post("/invite", invite);
router.post("/:id/resend-invite", resendInvitation);

export default router;
