// controllers/leaseController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";

const LEASE_SELECT = `
  l.lease_id            AS leaseId,
  l.unit_id             AS unitId,
  l.tenant_id           AS tenantId,
  l.tenancy_request_id  AS tenancyRequestId,
  l.start_date          AS startDate,
  l.end_date            AS endDate,
  l.monthly_rent        AS monthlyRent,
  l.security_deposit_amount AS securityDepositAmount,
  l.lease_status        AS leaseStatus,
  l.created_at          AS createdAt,
  u.full_name           AS tenantName,
  u.email               AS tenantEmail,
  u.phone               AS tenantPhone,
  un.unit_number        AS unitNumber,
  un.unit_name          AS unitName,
  un.status             AS unitStatus,
  pr.property_id        AS propertyId,
  pr.property_name      AS propertyName,
  pr.landlord_id        AS landlordId,
  ll.full_name          AS landlordName
`;

const LEASE_JOINS = `
  FROM leases l
  JOIN users u       ON u.user_id = l.tenant_id
  JOIN units un      ON un.unit_id = l.unit_id
  JOIN properties pr ON pr.property_id = un.property_id
  JOIN users ll      ON ll.user_id = pr.landlord_id
`;

/* ================================================================ */
/* GET /api/v1/leases                                                */
/* Landlord: all leases on their units                               */
/* Tenant:   own leases                                              */
/* Filters: ?status= &unitId= &tenantId=                             */
/* ================================================================ */
export const listLeases = asyncHandler(async (req, res) => {
  const { status, unitId, tenantId } = req.query;

  const where = [];
  const params = [];

  if (req.user.role === "LANDLORD") {
    where.push("pr.landlord_id = ?");
    params.push(req.user.userId);
  } else if (req.user.role === "TENANT") {
    where.push("l.tenant_id = ?");
    params.push(req.user.userId);
  } else {
    throw new AppError(403, "Forbidden");
  }

  if (status) {
    where.push("l.lease_status = ?");
    params.push(status);
  }
  if (unitId) {
    where.push("l.unit_id = ?");
    params.push(Number(unitId));
  }
  if (tenantId && req.user.role === "LANDLORD") {
    where.push("l.tenant_id = ?");
    params.push(Number(tenantId));
  }

  const [rows] = await query(
    `SELECT ${LEASE_SELECT} ${LEASE_JOINS}
      WHERE ${where.join(" AND ")}
      ORDER BY l.created_at DESC`,
    params,
  );

  res.json({ data: rows });
});

/* ================================================================ */
/* GET /api/v1/leases/:id                                            */
/* ================================================================ */
export const getLease = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid lease id");

  const [leaseRows] = await query(
    `SELECT ${LEASE_SELECT} ${LEASE_JOINS} WHERE l.lease_id = ?`,
    [id],
  );
  const lease = leaseRows[0];
  if (!lease) throw new AppError(404, "Lease not found");

  if (req.user.role === "LANDLORD" && lease.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && lease.tenantId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  // Attach financial context — outstanding balance, deposit status, recent payments
  const [balanceRows] = await query(
    `SELECT
       COALESCE((SELECT SUM(rc.amount) FROM rent_charges rc WHERE rc.lease_id = ?), 0) AS charged,
       COALESCE((SELECT SUM(pa.amount_allocated)
                   FROM payment_allocations pa
                   JOIN payments p ON p.payment_id = pa.payment_id
                  WHERE p.lease_id = ? AND p.status = 'CONFIRMED'), 0) AS paid`,
    [id, id],
  );
  const balanceRow = balanceRows[0];
  const outstanding = Math.max(
    0,
    Number(balanceRow.charged) - Number(balanceRow.paid),
  );

  const [depositRows] = await query(
    `SELECT sd.deposit_id AS depositId, sd.required_amount AS required,
            COALESCE(SUM(CASE WHEN dt.transaction_type IN ('RECEIVED','ADJUSTMENT')
                              THEN dt.amount
                              WHEN dt.transaction_type = 'REFUND'
                              THEN -dt.amount ELSE 0 END), 0) AS received
       FROM security_deposits sd
       LEFT JOIN deposit_transactions dt ON dt.deposit_id = sd.deposit_id
      WHERE sd.lease_id = ?
      GROUP BY sd.deposit_id`,
    [id],
  );
  const deposit = depositRows[0];

  const [recentPayments] = await query(
    `SELECT payment_id AS paymentId, amount, payment_method AS method,
            transaction_reference AS reference, payment_date AS paidAt
       FROM payments
      WHERE lease_id = ? AND status = 'CONFIRMED'
      ORDER BY payment_date DESC LIMIT 5`,
    [id],
  );

  res.json({
    data: {
      ...lease,
      balance: {
        charged: Number(balanceRow.charged),
        paid: Number(balanceRow.paid),
        outstanding,
      },
      deposit: deposit
        ? {
            depositId: deposit.depositId,
            required: Number(deposit.required),
            received: Number(deposit.received),
            shortfall: Math.max(
              0,
              Number(deposit.required) - Number(deposit.received),
            ),
          }
        : null,
      recentPayments,
    },
  });
});

/* ================================================================ */
/* POST /api/v1/leases            (LANDLORD only)                   */
/* Used when: manual creation, renew, or any path where tenancy      */
/* approval flow didn't auto-create (tenancy controller usually      */
/* handles this — this endpoint is the fallback / admin path).       */
/* body: { unitId, tenantId, startDate, endDate, monthlyRent,        */
/*         securityDepositAmount?, tenancyRequestId?,                */
/*         autoCreateDeposit?, autoCreateFirstCharge? }              */
/* ================================================================ */
export const createLease = asyncHandler(async (req, res) => {
  const {
    unitId,
    tenantId,
    startDate,
    endDate,
    monthlyRent,
    securityDepositAmount = 0,
    tenancyRequestId = null,
    autoCreateDeposit = true,
    autoCreateFirstCharge = true,
  } = req.body;

  // ---- validate shape ----
  if (!Number.isInteger(Number(unitId)) || Number(unitId) <= 0)
    throw new AppError(400, "unitId is required");
  if (!Number.isInteger(Number(tenantId)) || Number(tenantId) <= 0)
    throw new AppError(400, "tenantId is required");
  if (!startDate || !endDate)
    throw new AppError(400, "startDate and endDate are required");
  if (new Date(endDate) < new Date(startDate))
    throw new AppError(400, "endDate must be on or after startDate");
  if (typeof monthlyRent !== "number" || monthlyRent < 0)
    throw new AppError(400, "monthlyRent must be a non-negative number");
  if (typeof securityDepositAmount !== "number" || securityDepositAmount < 0)
    throw new AppError(
      400,
      "securityDepositAmount must be a non-negative number",
    );

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // ---- verify unit belongs to this landlord ----
    const [unitRows] = await conn.execute(
      `SELECT u.unit_id, u.monthly_rent, u.status,
              pr.landlord_id
         FROM units u
         JOIN properties pr ON pr.property_id = u.property_id
        WHERE u.unit_id = ?
        FOR UPDATE`,
      [unitId],
    );
    if (!unitRows.length) throw new AppError(404, "Unit not found");
    const unit = unitRows[0];
    if (unit.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");

    // ---- verify tenant exists and is active ----
    const [tenantRows] = await conn.execute(
      `SELECT user_id, role, account_status, full_name
         FROM users WHERE user_id = ? AND deleted_at IS NULL`,
      [tenantId],
    );
    if (!tenantRows.length) throw new AppError(404, "Tenant not found");
    const tenant = tenantRows[0];
    if (tenant.role !== "TENANT")
      throw new AppError(400, "Target user is not a tenant");
    if (tenant.account_status !== "ACTIVE")
      throw new AppError(409, "Tenant account is inactive");

    // ---- unit must not have any active/pending lease ----
    const [conflict] = await conn.execute(
      `SELECT lease_id, lease_status, start_date, end_date
         FROM leases
        WHERE unit_id = ? AND lease_status IN ('PENDING','ACTIVE')
        LIMIT 1`,
      [unitId],
    );
    if (conflict.length) {
      throw new AppError(
        409,
        `Unit already has a ${conflict[0].lease_status} lease (#${conflict[0].lease_id})`,
        "UNIT_NOT_AVAILABLE",
      );
    }

    // ---- insert lease ----
    const [insertRes] = await conn.execute(
      `INSERT INTO leases
         (unit_id, tenant_id, tenancy_request_id, start_date, end_date,
          monthly_rent, security_deposit_amount, lease_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
      [
        unitId,
        tenantId,
        tenancyRequestId,
        startDate,
        endDate,
        monthlyRent,
        securityDepositAmount,
      ],
    );
    const leaseId = insertRes.insertId;

    // ---- mark unit occupied ----
    await conn.execute(
      `UPDATE units SET status = 'OCCUPIED' WHERE unit_id = ?`,
      [unitId],
    );

    // ---- auto-create deposit ----
    let depositId = null;
    if (autoCreateDeposit && securityDepositAmount > 0) {
      const [dRes] = await conn.execute(
        `INSERT INTO security_deposits (lease_id, required_amount) VALUES (?, ?)`,
        [leaseId, securityDepositAmount],
      );
      depositId = dRes.insertId;
    }

    // ---- auto-create first rent charge ----
    let firstChargeId = null;
    if (autoCreateFirstCharge) {
      const start = new Date(startDate);
      const endOfFirstMonth = new Date(start);
      endOfFirstMonth.setMonth(endOfFirstMonth.getMonth() + 1);
      endOfFirstMonth.setDate(endOfFirstMonth.getDate() - 1);

      // Cap at end_date if lease is shorter than a month
      const periodEnd =
        new Date(endOfFirstMonth) > new Date(endDate)
          ? endDate
          : endOfFirstMonth;

      const dueDate = start;
      dueDate.setDate(dueDate.getDate() + 4); // 5-day grace from start

      const [cRes] = await conn.execute(
        `INSERT INTO rent_charges
           (lease_id, period_start, period_end, due_date, amount, description)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          leaseId,
          startDate,
          periodEnd.toISOString().slice(0, 10),
          dueDate.toISOString().slice(0, 10),
          monthlyRent,
          "First month rent",
        ],
      );
      firstChargeId = cRes.insertId;
    }

    await conn.commit();

    // ---- side effects (post-commit, never block) ----
    await log(
      req.user.userId,
      "CREATE_LEASE",
      "leases",
      leaseId,
      JSON.stringify({ unitId, tenantId, startDate, endDate, monthlyRent }),
    );

    await notify(
      tenantId,
      "LEASE",
      "Lease created",
      `Your lease for unit ${unitId} has started on ${startDate}.`,
      "leases",
      leaseId,
    );

    res.status(201).json({
      data: {
        leaseId,
        unitId,
        tenantId,
        startDate,
        endDate,
        monthlyRent,
        securityDepositAmount,
        leaseStatus: "ACTIVE",
        depositId,
        firstChargeId,
      },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

/* ================================================================ */
/* PATCH /api/v1/leases/:id            (LANDLORD only)              */
/* Safe updates: monthlyRent (future charges only), end_date        */
/* Cannot change: tenant, unit, start_date (those need terminate +  */
/* create a new lease — preserves history)                          */
/* ================================================================ */
export const updateLease = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid lease id");

  const [leaseRows] = await query(
    `SELECT l.lease_id, l.lease_status, l.start_date, l.end_date, l.monthly_rent,
            pr.landlord_id
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE l.lease_id = ?`,
    [id],
  );
  const lease = leaseRows[0];
  if (!lease) throw new AppError(404, "Lease not found");
  if (lease.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");
  if (lease.lease_status !== "ACTIVE" && lease.lease_status !== "PENDING") {
    throw new AppError(409, "Can only update ACTIVE or PENDING leases");
  }

  const { monthlyRent, endDate } = req.body;
  const sets = [];
  const params = [];

  if (monthlyRent !== undefined) {
    if (typeof monthlyRent !== "number" || monthlyRent < 0)
      throw new AppError(400, "monthlyRent must be a non-negative number");
    sets.push("monthly_rent = ?");
    params.push(monthlyRent);
  }
  if (endDate !== undefined) {
    if (new Date(endDate) < new Date(lease.start_date))
      throw new AppError(400, "endDate must be on or after startDate");
    sets.push("end_date = ?");
    params.push(endDate);
  }
  if (!sets.length) throw new AppError(400, "No updatable fields provided");

  params.push(id);
  await query(
    `UPDATE leases SET ${sets.join(", ")} WHERE lease_id = ?`,
    params,
  );

  await log(
    req.user.userId,
    "UPDATE_LEASE",
    "leases",
    id,
    JSON.stringify({ monthlyRent, endDate }),
  );

  res.json({ data: { leaseId: id, updatedFields: Object.keys(req.body) } });
});

/* ================================================================ */
/* PATCH /api/v1/leases/:id/terminate    (LANDLORD only)            */
/* Sets end_date = today, status = TERMINATED, frees the unit.      */
/* Does NOT touch outstanding rent or refund deposits — that's a    */
/* separate operation (refund endpoint in deposit module).          */
/* body: { reason? }                                                */
/* ================================================================ */
export const terminateLease = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid lease id");

  const { reason = null } = req.body || {};

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [leaseRows] = await conn.execute(
      `SELECT l.lease_id, l.lease_status, l.unit_id, l.tenant_id,
              pr.landlord_id
         FROM leases l
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties pr ON pr.property_id = un.property_id
        WHERE l.lease_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!leaseRows.length) throw new AppError(404, "Lease not found");
    const lease = leaseRows[0];

    if (lease.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (
      lease.lease_status === "TERMINATED" ||
      lease.lease_status === "COMPLETED"
    ) {
      throw new AppError(409, `Lease is already ${lease.lease_status}`);
    }

    const today = new Date().toISOString().slice(0, 10);

    await conn.execute(
      `UPDATE leases
          SET lease_status = 'TERMINATED',
              end_date = LEAST(end_date, ?)
        WHERE lease_id = ?`,
      [today, id],
    );

    // Free the unit only if no other active lease exists on it
    await conn.execute(
      `UPDATE units
          SET status = 'UNOCCUPIED'
        WHERE unit_id = ?
          AND NOT EXISTS (
            SELECT 1 FROM leases
             WHERE unit_id = ? AND lease_id <> ? AND lease_status = 'ACTIVE'
          )`,
      [lease.unit_id, lease.unit_id, id],
    );

    await conn.commit();

    await log(
      req.user.userId,
      "TERMINATE_LEASE",
      "leases",
      id,
      JSON.stringify({ reason, terminatedAt: today }),
    );

    await notify(
      lease.tenant_id,
      "LEASE",
      "Lease terminated",
      `Your lease has been terminated effective ${today}.`,
      "leases",
      id,
    );

    res.json({
      data: { leaseId: id, leaseStatus: "TERMINATED", endDate: today },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

/* ================================================================ */
/* POST /api/v1/leases/:id/renew          (LANDLORD only)           */
/* Creates a NEW lease starting when the current one ends.          */
/* Copies: unit, tenant, monthly_rent, deposit_amount.              */
/* body: { startDate?, endDate, monthlyRent? }                      */
/* ================================================================ */
export const renewLease = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid lease id");

  const { startDate, endDate, monthlyRent } = req.body;
  if (!endDate) throw new AppError(400, "endDate is required");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [leaseRows] = await conn.execute(
      `SELECT l.*, pr.landlord_id
         FROM leases l
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties pr ON pr.property_id = un.property_id
        WHERE l.lease_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!leaseRows.length) throw new AppError(404, "Lease not found");
    const old = leaseRows[0];

    if (old.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (old.lease_status !== "ACTIVE" && old.lease_status !== "COMPLETED") {
      throw new AppError(409, `Cannot renew a ${old.lease_status} lease`);
    }

    const renewalStart = startDate || old.end_date; // start when old ends by default
    if (new Date(endDate) < new Date(renewalStart)) {
      throw new AppError(400, "endDate must be on or after startDate");
    }

    // Any active/pending lease already on that unit? (excluding this old one)
    const [conflict] = await conn.execute(
      `SELECT lease_id FROM leases
        WHERE unit_id = ? AND lease_id <> ?
          AND lease_status IN ('PENDING','ACTIVE')
        LIMIT 1`,
      [old.unit_id, id],
    );
    if (conflict.length) {
      throw new AppError(
        409,
        "Unit already has another active lease",
        "UNIT_NOT_AVAILABLE",
      );
    }

    const newRent =
      typeof monthlyRent === "number" ? monthlyRent : Number(old.monthly_rent);

    const [insertRes] = await conn.execute(
      `INSERT INTO leases
         (unit_id, tenant_id, tenancy_request_id, start_date, end_date,
          monthly_rent, security_deposit_amount, lease_status)
       VALUES (?, ?, NULL, ?, ?, ?, ?, 'ACTIVE')`,
      [
        old.unit_id,
        old.tenant_id,
        renewalStart,
        endDate,
        newRent,
        old.security_deposit_amount,
      ],
    );
    const newLeaseId = insertRes.insertId;

    // Ensure unit is OCCUPIED (in case it was flipped by a race)
    await conn.execute(
      `UPDATE units SET status = 'OCCUPIED' WHERE unit_id = ?`,
      [old.unit_id],
    );

    // Generate first charge for the new lease
    const start = new Date(renewalStart);
    const endOfFirstMonth = new Date(start);
    endOfFirstMonth.setMonth(endOfFirstMonth.getMonth() + 1);
    endOfFirstMonth.setDate(endOfFirstMonth.getDate() - 1);
    const periodEnd =
      new Date(endOfFirstMonth) > new Date(endDate) ? endDate : endOfFirstMonth;

    const dueDate = new Date(start);
    dueDate.setDate(dueDate.getDate() + 4);

    const [cRes] = await conn.execute(
      `INSERT INTO rent_charges
         (lease_id, period_start, period_end, due_date, amount, description)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        newLeaseId,
        renewalStart,
        periodEnd.toISOString().slice(0, 10),
        dueDate.toISOString().slice(0, 10),
        newRent,
        "First month rent (renewal)",
      ],
    );

    await conn.commit();

    await log(
      req.user.userId,
      "RENEW_LEASE",
      "leases",
      newLeaseId,
      JSON.stringify({ previousLeaseId: id, startDate: renewalStart, endDate }),
    );

    await notify(
      old.tenant_id,
      "LEASE",
      "Lease renewed",
      `Your lease has been renewed from ${renewalStart} to ${endDate}.`,
      "leases",
      newLeaseId,
    );

    res.status(201).json({
      data: {
        newLeaseId,
        previousLeaseId: id,
        unitId: old.unit_id,
        tenantId: old.tenant_id,
        startDate: renewalStart,
        endDate,
        monthlyRent: newRent,
        firstChargeId: cRes.insertId,
      },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});
