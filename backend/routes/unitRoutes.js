// routes/unitRoutes.js
import { Router } from "express";
import {
  listUnits,
  listAvailableUnits,
  getUnit,
  createUnit,
  updateUnit,
  updateUnitStatus,
  deleteUnit,
} from "../controllers/unitController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

// Static paths first — must come before /:id
router.get("/available", listAvailableUnits);

router.get("/", requireRole("LANDLORD"), listUnits);
router.get("/:id", getUnit);
router.post("/", requireRole("LANDLORD"), createUnit);
router.patch("/:id", requireRole("LANDLORD"), updateUnit);
router.patch("/:id/status", requireRole("LANDLORD"), updateUnitStatus);
router.delete("/:id", requireRole("LANDLORD"), deleteUnit);

export default router;
