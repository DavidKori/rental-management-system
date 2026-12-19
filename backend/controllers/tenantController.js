// controllers/tenantController.js
import { query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { inviteTenant, resendInvite } from "../services/inviteService.js";

/* ================================================================ */
/* POST /api/v1/tenants/invite           (LANDLORD only)            */
/* body: { fullName, email, phone? }                                */
/* ================================================================ */
export const invite = asyncHandler(async (req, res) => {
  const { fullName, email, phone = null } = req.body;

  if (!fullName || String(fullName).trim().length < 2) {
    throw new AppError(400, "fullName must be at least 2 characters");
  }
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new AppError(400, "A valid email is required");
  }
  if (phone !== null && !/^\+?\d{9,15}$/.test(String(phone))) {
    throw new AppError(400, "phone must be 9–15 digits, optional leading +");
  }

  const result = await inviteTenant(req.user.userId, {
    fullName: String(fullName).trim(),
    email,
    phone,
  });

  await log(
    req.user.userId,
    "INVITE_TENANT",
    "users",
    result.userId,
    JSON.stringify({ email: result.email }),
  );

  res.status(201).json({ data: result });
});

/* ================================================================ */
/* POST /api/v1/tenants/:id/resend-invite   (LANDLORD only)         */
/* ================================================================ */
export const resendInvitation = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid tenant id");

  const result = await resendInvite(req.user.userId, id);
  await log(req.user.userId, "RESEND_TENANT_INVITE", "users", id, null);
  res.json({ data: result });
});

/* ================================================================ */
/* GET /api/v1/tenants                                              */
/* List landlord's tenants (all statuses, or filter)                */
/* ================================================================ */
export const listTenants = asyncHandler(async (req, res) => {
  const { status } = req.query;

  const where = [
    "u.role = 'TENANT'",
    "u.landlord_id = ?",
    "u.deleted_at IS NULL",
  ];
  const params = [req.user.userId];

  if (status && ["ACTIVE", "INACTIVE", "INVITED"].includes(status)) {
    where.push("u.account_status = ?");
    params.push(status);
  }

  const [rows] = await query(
    `SELECT u.user_id       AS userId,
            u.full_name     AS fullName,
            u.email,
            u.phone,
            u.account_status AS accountStatus,
            u.created_at    AS createdAt,
            u.invite_expires_at AS inviteExpiresAt,
            (SELECT COUNT(*) FROM leases l
              WHERE l.tenant_id = u.user_id AND l.lease_status = 'ACTIVE') AS activeLeaseCount
       FROM users u
      WHERE ${where.join(" AND ")}
      ORDER BY u.created_at DESC`,
    params,
  );

  res.json({
    data: rows.map((r) => ({
      ...r,
      activeLeaseCount: Number(r.activeLeaseCount),
    })),
  });
});
