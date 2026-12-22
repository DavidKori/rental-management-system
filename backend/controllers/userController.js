// controllers/userController.js
import { query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";

const PUBLIC_FIELDS = `
  user_id      AS userId,
  full_name    AS fullName,
  email,
  phone,
  role,
  account_status AS accountStatus,
  landlord_id  AS landlordId,
  created_at   AS createdAt,
  updated_at   AS updatedAt
`;

/* -------------------------------------------------------------- */
/* GET /api/v1/users                                              */
/* Landlord: sees self + own tenants. Tenant: sees only self.     */
/* -------------------------------------------------------------- */
export const listUsers = asyncHandler(async (req, res) => {
  const { role, status, search } = req.query;
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const limit = Math.min(
    100,
    Math.max(1, parseInt(req.query.limit || "20", 10)),
  );
  const offset = (page - 1) * limit;

  const where = ["deleted_at IS NULL"];
  const params = [];

  if (req.user.role === "LANDLORD") {
    where.push("(user_id = ? OR (landlord_id = ? AND role = ?))");
    params.push(req.user.userId, req.user.userId, "TENANT");
  } else {
    where.push("user_id = ?");
    params.push(req.user.userId);
  }

  if (role) {
    where.push("role = ?");
    params.push(role);
  }
  if (status) {
    where.push("account_status = ?");
    params.push(status);
  }
  if (search) {
    where.push("(full_name LIKE ? OR email LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await query(
    `SELECT ${PUBLIC_FIELDS}
       FROM users ${whereSql}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM users ${whereSql}`,
    params,
  );

  res.json({
    data: rows,
    meta: {
      page,
      limit,
      total: Number(total),
      pages: Math.ceil(Number(total) / limit),
    },
  });
});

/* -------------------------------------------------------------- */
/* GET /api/v1/users/:id                                          */
/* Landlord: any user in their scope. Tenant: only self.          */
/* -------------------------------------------------------------- */
export const getUser = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid user id");

  if (req.user.role === "TENANT" && req.user.userId !== id) {
    throw new AppError(403, "Forbidden");
  }

  const [userRows] = await query(
    `SELECT ${PUBLIC_FIELDS} FROM users WHERE user_id = ? AND deleted_at IS NULL`,
    [id],
  );
  const user = userRows[0];
  if (!user) throw new AppError(404, "User not found");

  // Landlord can only see tenants linked to them (or themselves)
  if (
    req.user.role === "LANDLORD" &&
    user.userId !== req.user.userId &&
    !(user.role === "TENANT" && user.landlordId === req.user.userId)
  ) {
    throw new AppError(403, "Forbidden");
  }

  // Attach current active lease (if any)
  const [leaseRows] = await query(
    `SELECT l.lease_id AS leaseId,
            l.start_date AS startDate,
            l.end_date AS endDate,
            l.monthly_rent AS monthlyRent,
            l.lease_status AS leaseStatus,
            u.unit_id AS unitId,
            u.unit_number AS unitNumber,
            u.unit_name AS unitName,
            u.status AS unitStatus,
            p.property_id AS propertyId,
            p.property_name AS propertyName
       FROM leases l
       JOIN units u ON u.unit_id = l.unit_id
       JOIN properties p ON p.property_id = u.property_id
      WHERE l.tenant_id = ? AND l.lease_status = 'ACTIVE'
      LIMIT 1`,
    [id],
  );
  const lease = leaseRows[0];

  res.json({ data: { ...user, currentLease: lease || null } });
});

/* -------------------------------------------------------------- */
/* PATCH /api/v1/users/:id                                        */
/* Self OR landlord. Allowed fields: fullName, phone.             */
/* -------------------------------------------------------------- */
export const updateUser = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid user id");

  if (req.user.role === "TENANT" && req.user.userId !== id) {
    throw new AppError(403, "Forbidden");
  }

  const { fullName, phone } = req.body;
  const sets = [];
  const params = [];

  if (fullName !== undefined) {
    if (typeof fullName !== "string" || fullName.trim().length < 2) {
      throw new AppError(400, "fullName must be at least 2 characters");
    }
    sets.push("full_name = ?");
    params.push(fullName.trim());
  }
  if (phone !== undefined) {
    if (phone !== null && !/^\+?\d{9,15}$/.test(String(phone))) {
      throw new AppError(400, "phone must be 9–15 digits, optional leading +");
    }
    sets.push("phone = ?");
    params.push(phone);
  }

  if (!sets.length) throw new AppError(400, "No updatable fields provided");

  params.push(id);
  const [result] = await query(
    `UPDATE users SET ${sets.join(", ")} WHERE user_id = ? AND deleted_at IS NULL`,
    params,
  );
  if (result.affectedRows === 0) throw new AppError(404, "User not found");

  const [updatedRows] = await query(
    `SELECT ${PUBLIC_FIELDS} FROM users WHERE user_id = ?`,
    [id],
  );
  const updated = updatedRows[0];

  await log(
    req.user.userId,
    "UPDATE_USER",
    "users",
    id,
    JSON.stringify({ fields: Object.keys(req.body) }),
  );
  res.json({ data: updated });
});

/* -------------------------------------------------------------- */
/* PATCH /api/v1/users/:id/status    (LANDLORD only)              */
/* -------------------------------------------------------------- */
export const updateUserStatus = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid user id");

  const { accountStatus } = req.body;
  if (!["ACTIVE", "INACTIVE"].includes(accountStatus)) {
    throw new AppError(400, "accountStatus must be ACTIVE or INACTIVE");
  }

  // Don't allow landlord to deactivate a tenant with an active lease
  if (accountStatus === "INACTIVE") {
    const [leaseRows] = await query(
      `SELECT lease_id FROM leases WHERE tenant_id = ? AND lease_status = 'ACTIVE' LIMIT 1`,
      [id],
    );
    if (leaseRows.length) {
      throw new AppError(
        409,
        "Cannot deactivate tenant with an active lease",
        "ACTIVE_LEASE_EXISTS",
      );
    }
  }

  const [result] = await query(
    `UPDATE users SET account_status = ? WHERE user_id = ? AND deleted_at IS NULL`,
    [accountStatus, id],
  );
  if (result.affectedRows === 0) throw new AppError(404, "User not found");

  await log(
    req.user.userId,
    "UPDATE_USER_STATUS",
    "users",
    id,
    JSON.stringify({ accountStatus }),
  );
  res.json({ data: { userId: id, accountStatus } });
});

/* -------------------------------------------------------------- */
/* DELETE /api/v1/users/:id          (LANDLORD only, soft delete) */
/* -------------------------------------------------------------- */
export const deleteUser = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid user id");

  if (id === req.user.userId) throw new AppError(400, "Cannot delete yourself");

  const [leaseRows] = await query(
    `SELECT lease_id FROM leases WHERE tenant_id = ? AND lease_status = 'ACTIVE' LIMIT 1`,
    [id],
  );
  if (leaseRows.length) {
    throw new AppError(
      409,
      "Cannot delete user with an active lease",
      "ACTIVE_LEASE_EXISTS",
    );
  }

  const [result] = await query(
    `UPDATE users SET deleted_at = NOW(), account_status = 'INACTIVE'
      WHERE user_id = ? AND deleted_at IS NULL`,
    [id],
  );
  if (result.affectedRows === 0) throw new AppError(404, "User not found");

  await log(req.user.userId, "DELETE_USER", "users", id, null);
  res.status(204).send();
});
