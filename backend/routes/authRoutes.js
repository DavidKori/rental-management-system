// routes/authRoutes.js
import { Router } from "express";
import {
  register,
  login,
  acceptInvite,
  refresh,
  me,
  logout,
} from "../controllers/authController.js";
import { protect } from "../middlewares/authMiddleware.js";

const router = Router();

router.post("/register", register); // LANDLORD only (guard inside)
router.post("/login", login);
router.post("/accept-invite", acceptInvite); // public — token proves identity
router.post("/refresh", refresh);
router.post("/logout", logout);
router.get("/me", protect, me);

export default router;
