// routes/userRoutes.js
import { Router } from "express";
import {
  listUsers,
  getUser,
  updateUser,
  updateUserStatus,
  deleteUser,
} from "../controllers/userController.js";
import { requireRole } from "../middlewares/roleMiddleware.js";
import { validate } from "../middlewares/validateMiddleware.js";

const router = Router();

const listQuerySchema = (q) => {
  const errs = [];
  if (q.page && (!/^\d+$/.test(q.page) || Number(q.page) < 1))
    errs.push("page must be a positive integer");
  if (q.limit && (!/^\d+$/.test(q.limit) || Number(q.limit) > 100))
    errs.push("limit must be 1–100");
  if (q.role && !["TENANT", "LANDLORD"].includes(q.role))
    errs.push("role invalid");
  if (q.status && !["ACTIVE", "INACTIVE"].includes(q.status))
    errs.push("status invalid");
  return errs;
};

const updateBodySchema = (b) => {
  const errs = [];
  if (
    b.fullName !== undefined &&
    (typeof b.fullName !== "string" || b.fullName.trim().length < 2)
  ) {
    errs.push("fullName must be >= 2 chars");
  }
  if (
    b.phone !== undefined &&
    b.phone !== null &&
    !/^\+?\d{9,15}$/.test(String(b.phone))
  ) {
    errs.push("phone must be 9–15 digits, optional leading +");
  }
  return errs;
};

const statusBodySchema = (b) => {
  if (!["ACTIVE", "INACTIVE"].includes(b.accountStatus)) {
    return ["accountStatus must be ACTIVE or INACTIVE"];
  }
  return [];
};

router.get("/", validate({ query: listQuerySchema }), listUsers);
router.get("/:id", getUser);
router.patch("/:id", validate({ body: updateBodySchema }), updateUser);
router.patch(
  "/:id/status",
  requireRole("LANDLORD"),
  validate({ body: statusBodySchema }),
  updateUserStatus,
);
router.delete("/:id", requireRole("LANDLORD"), deleteUser);

export default router;
