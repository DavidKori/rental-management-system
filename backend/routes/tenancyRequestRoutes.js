// routes/tenancyRequestRoutes.js
import { Router } from "express";
import {
  listRequests,
  getRequest,
  createRequest,
  approveRequest,
  rejectRequest,
} from "../controllers/tenancyRequestController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.get("/", listRequests);
router.get("/:id", getRequest);
router.post("/", requireRole("TENANT"), createRequest);
router.patch("/:id/approve", requireRole("LANDLORD"), approveRequest);
router.patch("/:id/reject", requireRole("LANDLORD"), rejectRequest);

export default router;
