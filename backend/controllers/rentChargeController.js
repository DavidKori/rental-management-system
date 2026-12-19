// controllers/rentChargeController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";
import { sendMail } from "../services/emailService.js";
import { rentDue } from "../services/emailTemplates.js";

const CHARGE_SELECT = `
  rc.charge_id     AS chargeId,
  rc.lease_id      AS leaseId,
  rc.period_start  AS periodStart,
  rc.period_end    AS periodEnd,
  rc.due_date      AS dueDate,
  rc.amount,
  rc.description,
  rc.created_at    AS createdAt,
  COALESCE(SUM(pa.amount_allocated), 0) AS allocatedAmount,
  (rc.amount - COALESCE(SUM(pa.amount_allocated), 0)) AS balance,
  t.user_id        AS tenantId,
  t.full_name      AS tenantName,
  un.unit_id       AS unitId,
  un.unit_number   AS unitNumber,
  p.property_id    AS propertyId,
  p.property_name  AS propertyName,
  p.landlord_id    AS landlordId
`;

const CHARGE_JOINS = `
  FROM rent_charges rc
  JOIN leases l      ON l.lease_id = rc.lease_id
  JOIN users t       ON t.user_id = l.tenant_id
  JOIN units un      ON un.unit_id = l.unit_id
  JOIN properties p  ON p.property_id = un.property_id
  LEFT JOIN payment_allocations pa ON pa.charge_id = rc.charge_id
`;

const CHARGE_GROUP = `GROUP BY rc.charge_id`;

/* ================================================================ */
/* GET /api/v1/rent-charges                                          */
/* Landlord: charges on own properties                               */
/* Tenant:   own charges                                             */
/* Filters: ?leaseId= &status=paid|partial|unpaid &from= &to=        */
/* ================================================================ */
export const listCharges = asyncHandler(async (req, res) => {
  const { leaseId, status, from, to } = req.query;

  const where = [];
  const params = [];

  if (req.user.role === "LANDLORD") {
    where.push("p.landlord_id = ?");
    params.push(req.user.userId);
  } else if (req.user.role === "TENANT") {
    where.push("l.tenant_id = ?");
    params.push(req.user.userId);
  } else {
    throw new AppError(403, "Forbidden");
  }

  if (leaseId) {
    where.push("rc.lease_id = ?");
    params.push(Number(leaseId));
  }
  if (from) {
    where.push("rc.period_start >= ?");
    params.push(from);
  }
  if (to) {
    where.push("rc.period_end <= ?");
    params.push(to);
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const [rows] = await query(
    `SELECT ${CHARGE_SELECT} ${CHARGE_JOINS}
      ${whereSql}
      ${CHARGE_GROUP}
      ORDER BY rc.due_date DESC, rc.charge_id DESC`,
    params,
  );

  const data = rows.map((c) => {
    const amount = Number(c.amount);
    const allocated = Number(c.allocatedAmount);
    const balance = amount - allocated;
    return {
      ...c,
      amount,
      allocatedAmount: allocated,
      balance,
      status: balance <= 0 ? "PAID" : allocated > 0 ? "PARTIAL" : "UNPAID",
    };
  });

  // In-memory status filter (computed field)
  const filtered = status
    ? data.filter((c) => c.status === status.toUpperCase())
    : data;

  res.json({ data: filtered });
});

/* ================================================================ */
/* GET /api/v1/rent-charges/:id                                      */
/* ================================================================ */
export const getCharge = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid charge id");

  const [row] = await query(
    `SELECT ${CHARGE_SELECT} ${CHARGE_JOINS}
      WHERE rc.charge_id = ?
      ${CHARGE_GROUP}`,
    [id],
  );
  if (!row) throw new AppError(404, "Rent charge not found");

  if (req.user.role === "LANDLORD" && row.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && row.tenantId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  // Allocation breakdown
  const [allocations] = await query(
    `SELECT pa.allocation_id    AS allocationId,
            pa.amount_allocated AS amountAllocated,
            p.payment_id        AS paymentId,
            p.amount            AS paymentAmount,
            p.payment_method    AS paymentMethod,
            p.transaction_reference AS transactionReference,
            p.payment_date      AS paymentDate,
            p.status            AS paymentStatus
       FROM payment_allocations pa
       JOIN payments p ON p.payment_id = pa.payment_id
      WHERE pa.charge_id = ?
      ORDER BY p.payment_date ASC`,
    [id],
  );

  const amount = Number(row.amount);
  const allocated = Number(row.allocatedAmount);
  const balance = amount - allocated;

  res.json({
    data: {
      ...row,
      amount,
      allocatedAmount: allocated,
      balance,
      status: balance <= 0 ? "PAID" : allocated > 0 ? "PARTIAL" : "UNPAID",
      allocations,
    },
  });
});

/* ================================================================ */
/* GET /api/v1/rent-charges/leases/:leaseId                          */
/* All charges for one lease — the most common query for the UI.     */
/* ================================================================ */
export const listChargesByLease = asyncHandler(async (req, res) => {
  const leaseId = Number(req.params.leaseId);
  if (!Number.isInteger(leaseId) || leaseId <= 0)
    throw new AppError(400, "Invalid lease id");

  // Access check
  const [lease] = await query(
    `SELECT l.lease_id, l.tenant_id, p.landlord_id
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties p ON p.property_id = un.property_id
      WHERE l.lease_id = ?`,
    [leaseId],
  );
  if (!lease) throw new AppError(404, "Lease not found");
  if (req.user.role === "LANDLORD" && lease.landlord_id !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && lease.tenant_id !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  const [rows] = await query(
    `SELECT ${CHARGE_SELECT} ${CHARGE_JOINS}
      WHERE rc.lease_id = ?
      ${CHARGE_GROUP}
      ORDER BY rc.due_date ASC, rc.charge_id ASC`,
    [leaseId],
  );

  const data = rows.map((c) => {
    const amount = Number(c.amount);
    const allocated = Number(c.allocatedAmount);
    const balance = amount - allocated;
    return {
      ...c,
      amount,
      allocatedAmount: allocated,
      balance,
      status: balance <= 0 ? "PAID" : allocated > 0 ? "PARTIAL" : "UNPAID",
    };
  });

  // Summary
  const summary = data.reduce(
    (acc, c) => {
      acc.totalCharged += c.amount;
      acc.totalAllocated += c.allocatedAmount;
      acc.totalOutstanding += c.balance;
      return acc;
    },
    { totalCharged: 0, totalAllocated: 0, totalOutstanding: 0 },
  );

  res.json({ data, summary });
});

/* ================================================================ */
/* POST /api/v1/rent-charges            (LANDLORD only)             */
/* Manual charge — late fee, utility, damage recovery, etc.          */
/* body: { leaseId, periodStart, periodEnd, dueDate, amount,         */
/*         description? }                                            */
/* ================================================================ */
export const createCharge = asyncHandler(async (req, res) => {
  const {
    leaseId,
    periodStart,
    periodEnd,
    dueDate,
    amount,
    description = null,
  } = req.body;

  if (!Number.isInteger(Number(leaseId)) || Number(leaseId) <= 0)
    throw new AppError(400, "leaseId is required");
  if (!periodStart || !/^\d{4}-\d{2}-\d{2}$/.test(periodStart))
    throw new AppError(400, "periodStart must be YYYY-MM-DD");
  if (!periodEnd || !/^\d{4}-\d{2}-\d{2}$/.test(periodEnd))
    throw new AppError(400, "periodEnd must be YYYY-MM-DD");
  if (periodEnd < periodStart)
    throw new AppError(400, "periodEnd must be on or after periodStart");
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate))
    throw new AppError(400, "dueDate must be YYYY-MM-DD");
  if (typeof amount !== "number" || amount < 0)
    throw new AppError(400, "amount must be a non-negative number");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock the lease + ownership
    const [leaseRows] = await conn.execute(
      `SELECT l.lease_id, l.lease_status, l.tenant_id,
              u.full_name AS tenant_name, u.email AS tenant_email,
              un.unit_number, p.property_name, p.landlord_id
         FROM leases l
         JOIN users u       ON u.user_id = l.tenant_id
         JOIN units un      ON un.unit_id = l.unit_id
         JOIN properties p  ON p.property_id = un.property_id
        WHERE l.lease_id = ?
        FOR UPDATE`,
      [Number(leaseId)],
    );
    if (!leaseRows.length) throw new AppError(404, "Lease not found");
    const lease = leaseRows[0];
    if (lease.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (lease.lease_status !== "ACTIVE" && lease.lease_status !== "PENDING") {
      throw new AppError(409, "Cannot add a charge to a closed lease");
    }

    const [insRes] = await conn.execute(
      `INSERT INTO rent_charges
         (lease_id, period_start, period_end, due_date, amount, description)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [Number(leaseId), periodStart, periodEnd, dueDate, amount, description],
    );
    const chargeId = insRes.insertId;

    await conn.commit();

    await log(
      req.user.userId,
      "CREATE_RENT_CHARGE",
      "rent_charges",
      chargeId,
      JSON.stringify({ leaseId: Number(leaseId), amount, description }),
    );

    await notify(
      lease.tenant_id,
      "PAYMENT",
      "New charge added",
      `A new charge of KES ${amount.toLocaleString()} (${description || "rent"}) has been added to your lease, due ${dueDate}.`,
      "rent_charges",
      chargeId,
    );

    // Fire-and-forget email — post-commit, never blocks the response
    if (lease.tenant_email) {
      const tpl = rentDue({
        name: lease.tenant_name,
        amount,
        periodStart,
        periodEnd,
        dueDate,
        description: description || "Rent",
        propertyName: lease.property_name,
        unitNumber: lease.unit_number,
      });
      await sendMail({ to: lease.tenant_email, ...tpl });
    }

    res.status(201).json({
      data: {
        chargeId,
        leaseId: Number(leaseId),
        periodStart,
        periodEnd,
        dueDate,
        amount,
        description,
        allocatedAmount: 0,
        balance: amount,
        status: "UNPAID",
      },
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === "ER_DUP_ENTRY") {
      throw new AppError(
        409,
        "A charge already exists for this lease and period",
        "DUPLICATE_CHARGE_PERIOD",
      );
    }
    throw err;
  } finally {
    conn.release();
  }
});

/* ================================================================ */
/* DELETE /api/v1/rent-charges/:id      (LANDLORD only)             */
/* Void a charge — only if no allocations exist.                     */
/* ================================================================ */
export const deleteCharge = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid charge id");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT rc.charge_id, rc.amount, p.landlord_id
         FROM rent_charges rc
         JOIN leases l ON l.lease_id = rc.lease_id
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties p ON p.property_id = un.property_id
        WHERE rc.charge_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!rows.length) throw new AppError(404, "Rent charge not found");
    if (rows[0].landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");

    const [allocRows] = await conn.execute(
      `SELECT COUNT(*) AS c FROM payment_allocations WHERE charge_id = ?`,
      [id],
    );
    if (Number(allocRows[0].c) > 0) {
      throw new AppError(
        409,
        "Cannot delete a charge that has payment allocations. Reverse the payments first.",
        "CHARGE_HAS_ALLOCATIONS",
      );
    }

    await conn.execute(`DELETE FROM rent_charges WHERE charge_id = ?`, [id]);
    await conn.commit();

    await log(req.user.userId, "DELETE_RENT_CHARGE", "rent_charges", id, null);
    res.status(204).send();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});
