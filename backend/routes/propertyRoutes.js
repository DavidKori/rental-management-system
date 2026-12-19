// routes/propertyRoutes.js
import { Router } from "express";
import {
  listProperties,
  getProperty,
  listPropertyUnits,
  createProperty,
  updateProperty,
  deleteProperty,
} from "../controllers/propertyController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";

const router = Router();

router.get("/", requireRole("LANDLORD"), listProperties);
router.get("/:id", getProperty);
router.get("/:id/units", listPropertyUnits);
router.post("/", requireRole("LANDLORD"), createProperty);
router.patch("/:id", requireRole("LANDLORD"), updateProperty);
router.delete("/:id", requireRole("LANDLORD"), deleteProperty);

export default router;
