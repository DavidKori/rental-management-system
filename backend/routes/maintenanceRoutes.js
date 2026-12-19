// routes/maintenanceRoutes.js
import { Router } from "express";
import {
  listMaintenance,
  getMaintenance,
  createMaintenance,
  assignMaintenance,
  completeMaintenance,
  rejectMaintenance,
} from "../controllers/maintenanceController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.get("/", listMaintenance);
router.get("/:id", getMaintenance);
router.post("/", requireRole("TENANT"), createMaintenance);
router.patch("/:id/assign", requireRole("LANDLORD"), assignMaintenance);
router.patch("/:id/complete", requireRole("LANDLORD"), completeMaintenance);
router.patch("/:id/reject", requireRole("LANDLORD"), rejectMaintenance);

export default router;
