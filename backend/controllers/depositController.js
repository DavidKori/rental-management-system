// controllers/depositController.js
import { pool } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";

/* ================================================================ */
/* Helper: compute balance for a deposit inside a connection         */
/* (must take a connection so it can be part of a transaction)       */
/* ================================================================ */
async function computeBalance(conn, depositId) {
  const [rows] = await conn.execute(
    `SELECT
       COALESCE(SUM(CASE WHEN transaction_type IN ('RECEIVED','ADJUSTMENT')
                         THEN amount ELSE 0 END), 0) AS credits,
       COALESCE(SUM(CASE WHEN transaction_type = 'REFUND'
                         THEN amount ELSE 0 END), 0) AS debits
       FROM deposit_transactions
      WHERE deposit_id = ?`,
    [depositId],
  );
  const credits = Number(rows[0].credits);
  const debits = Number(rows[0].debits);
  return { credits, debits, balance: credits - debits };
}

/* ================================================================ */
/* GET /api/v1/deposits                                              */
/* Landlord: all deposits on their properties' active leases         */
/* Tenant:   own deposit (on their active lease)                     */
/* Optional: ?leaseId= ?status=paid|partial|unpaid                   */
/* ================================================================ */
export const listDeposits = asyncHandler(async (req, res) => {
  const { leaseId, status } = req.query;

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

  if (leaseId) {
    where.push("sd.lease_id = ?");
    params.push(Number(leaseId));
  }

  const [rows] = await query(
    `SELECT sd.deposit_id        AS depositId,
            sd.lease_id          AS leaseId,
            sd.required_amount   AS requiredAmount,
            sd.created_at        AS createdAt,
            l.lease_status       AS leaseStatus,
            u.user_id            AS tenantId,
            u.full_name          AS tenantName,
            un.unit_id           AS unitId,
            un.unit_number       AS unitNumber,
            pr.property_id       AS propertyId,
            pr.property_name     AS propertyName,
            COALESCE(SUM(CASE WHEN dt.transaction_type IN ('RECEIVED','ADJUSTMENT')
                              THEN dt.amount ELSE 0 END), 0) AS credits,
            COALESCE(SUM(CASE WHEN dt.transaction_type = 'REFUND'
                              THEN dt.amount ELSE 0 END), 0) AS debits
       FROM security_deposits sd
       JOIN leases l      ON l.lease_id = sd.lease_id
       JOIN users u       ON u.user_id = l.tenant_id
       JOIN units un      ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
       LEFT JOIN deposit_transactions dt ON dt.deposit_id = sd.deposit_id
      WHERE ${where.join(" AND ")}
      GROUP BY sd.deposit_id
      ORDER BY sd.created_at DESC`,
    params,
  );

  const data = rows.map((r) => {
    const received = Number(r.credits) - Number(r.debits);
    const required = Number(r.requiredAmount);
    const computedStatus =
      received <= 0 ? "UNPAID" : received < required ? "PARTIAL" : "PAID";
    return {
      depositId: r.depositId,
      leaseId: r.leaseId,
      leaseStatus: r.leaseStatus,
      tenant: { userId: r.tenantId, fullName: r.tenantName },
      unit: { unitId: r.unitId, unitNumber: r.unitNumber },
      property: { propertyId: r.propertyId, propertyName: r.propertyName },
      requiredAmount: required,
      receivedAmount: received,
      shortfall: Math.max(0, required - received),
      status: computedStatus,
      createdAt: r.createdAt,
    };
  });

  // in-memory status filter (computed field, can't filter in SQL cleanly)
  const filtered = status ? data.filter((d) => d.status === status) : data;

  res.json({ data: filtered });
});

/* ================================================================ */
/* GET /api/v1/deposits/:id                                          */
/* ================================================================ */
export const getDeposit = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid deposit id");

  const [deposit] = await query(
    `SELECT sd.deposit_id      AS depositId,
            sd.lease_id        AS leaseId,
            sd.required_amount AS requiredAmount,
            sd.created_at      AS createdAt,
            l.lease_status     AS leaseStatus,
            l.start_date       AS leaseStart,
            l.end_date         AS leaseEnd,
            u.user_id          AS tenantId,
            u.full_name        AS tenantName,
            u.email            AS tenantEmail,
            u.phone            AS tenantPhone,
            un.unit_id         AS unitId,
            un.unit_number     AS unitNumber,
            pr.property_id     AS propertyId,
            pr.property_name   AS propertyName,
            pr.landlord_id     AS landlordId
       FROM security_deposits sd
       JOIN leases l      ON l.lease_id = sd.lease_id
       JOIN users u       ON u.user_id = l.tenant_id
       JOIN units un      ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE sd.deposit_id = ?`,
    [id],
  );
  if (!deposit) throw new AppError(404, "Deposit not found");

  // Access check
  if (req.user.role === "LANDLORD" && deposit.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && deposit.tenantId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  const transactions = await query(
    `SELECT dt.transaction_id   AS transactionId,
            dt.transaction_type AS type,
            dt.amount,
            dt.transaction_date AS date,
            dt.reference,
            dt.notes,
            dt.created_at       AS createdAt,
            recorder.user_id    AS recordedById,
            recorder.full_name  AS recordedByName
       FROM deposit_transactions dt
       JOIN users recorder ON recorder.user_id = dt.recorded_by
      WHERE dt.deposit_id = ?
      ORDER BY dt.transaction_date ASC, dt.transaction_id ASC`,
    [id],
  );

  let credits = 0,
    debits = 0;
  for (const t of transactions) {
    const amt = Number(t.amount);
    if (t.type === "REFUND") debits += amt;
    else credits += amt; // RECEIVED, ADJUSTMENT
  }
  const received = credits - debits;
  const required = Number(deposit.requiredAmount);

  res.json({
    data: {
      depositId: deposit.depositId,
      leaseId: deposit.leaseId,
      leaseStatus: deposit.leaseStatus,
      leaseStart: deposit.leaseStart,
      leaseEnd: deposit.leaseEnd,
      tenant: {
        userId: deposit.tenantId,
        fullName: deposit.tenantName,
        email: deposit.tenantEmail,
        phone: deposit.tenantPhone,
      },
      unit: { unitId: deposit.unitId, unitNumber: deposit.unitNumber },
      property: {
        propertyId: deposit.propertyId,
        propertyName: deposit.propertyName,
      },
      requiredAmount: required,
      receivedAmount: received,
      shortfall: Math.max(0, required - received),
      status:
        received <= 0 ? "UNPAID" : received < required ? "PARTIAL" : "PAID",
      createdAt: deposit.createdAt,
      transactions,
    },
  });
});

/* ================================================================ */
/* POST /api/v1/deposits                                             */
/* LANDLORD creates the deposit row for a lease (usually automatic    */
/* on tenancy approval, but expose manual creation too)               */
/* body: { leaseId, requiredAmount }                                  */
/* ================================================================ */
export const createDeposit = asyncHandler(async (req, res) => {
  const { leaseId, requiredAmount } = req.body;
  if (!Number.isInteger(Number(leaseId)) || Number(leaseId) <= 0) {
    throw new AppError(400, "leaseId is required");
  }
  if (typeof requiredAmount !== "number" || requiredAmount < 0) {
    throw new AppError(400, "requiredAmount must be a non-negative number");
  }

  const [lease] = await query(
    `SELECT l.lease_id, l.lease_status, pr.landlord_id
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE l.lease_id = ?`,
    [leaseId],
  );
  if (!lease) throw new AppError(404, "Lease not found");
  if (lease.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");
  if (lease.lease_status !== "ACTIVE" && lease.lease_status !== "PENDING") {
    throw new AppError(409, "Cannot create deposit for a non-active lease");
  }

  const [existing] = await query(
    `SELECT deposit_id FROM security_deposits WHERE lease_id = ?`,
    [leaseId],
  );
  if (existing.length) {
    throw new AppError(
      409,
      "Deposit already exists for this lease",
      "DEPOSIT_EXISTS",
    );
  }

  const [result] = await query(
    `INSERT INTO security_deposits (lease_id, required_amount) VALUES (?, ?)`,
    [leaseId, requiredAmount],
  );

  await log(
    req.user.userId,
    "CREATE_DEPOSIT",
    "security_deposits",
    result.insertId,
    JSON.stringify({ leaseId, requiredAmount }),
  );

  res.status(201).json({
    data: {
      depositId: result.insertId,
      leaseId,
      requiredAmount,
      receivedAmount: 0,
      status: "UNPAID",
    },
  });
});

/* ================================================================ */
/* POST /api/v1/deposits/:id/transactions                            */
/* LANDLORD records a RECEIVED / REFUND / ADJUSTMENT                 */
/* body: { type, amount, date?, reference?, notes? }                 */
/* ================================================================ */
export const recordTransaction = asyncHandler(async (req, res) => {
  const depositId = Number(req.params.id);
  if (!Number.isInteger(depositId) || depositId <= 0)
    throw new AppError(400, "Invalid deposit id");

  const {
    type,
    amount,
    date = null,
    reference = null,
    notes = null,
  } = req.body;

  if (!["RECEIVED", "REFUND", "ADJUSTMENT"].includes(type)) {
    throw new AppError(400, "type must be RECEIVED, REFUND, or ADJUSTMENT");
  }
  if (typeof amount !== "number" || amount <= 0) {
    throw new AppError(400, "amount must be a positive number");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock the deposit row so concurrent refunds can't race
    const [depRows] = await conn.execute(
      `SELECT sd.deposit_id, sd.lease_id, sd.required_amount, pr.landlord_id, l.tenant_id
         FROM security_deposits sd
         JOIN leases l ON l.lease_id = sd.lease_id
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties pr ON pr.property_id = un.property_id
        WHERE sd.deposit_id = ?
        FOR UPDATE`,
      [depositId],
    );
    if (!depRows.length) throw new AppError(404, "Deposit not found");
    const dep = depRows[0];
    if (dep.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");

    const { balance } = await computeBalance(conn, depositId);

    if (type === "REFUND" && amount > balance) {
      throw new AppError(
        409,
        `Refund exceeds current balance (${balance}). Cannot refund ${amount}.`,
        "REFUND_EXCEEDS_BALANCE",
      );
    }

    const transactionDate = date ? new Date(date) : new Date();

    const [insertRes] = await conn.execute(
      `INSERT INTO deposit_transactions
         (deposit_id, recorded_by, transaction_type, amount, transaction_date, reference, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        depositId,
        req.user.userId,
        type,
        amount,
        transactionDate,
        reference,
        notes,
      ],
    );

    await conn.commit();

    // Side effects AFTER commit (don't block the DB tx on these)
    const newBalance = type === "REFUND" ? balance - amount : balance + amount;

    await log(
      req.user.userId,
      `DEPOSIT_${type}`,
      "deposit_transactions",
      insertRes.insertId,
      JSON.stringify({ depositId, amount, newBalance }),
    );

    // Notify tenant (they care when money lands or is refunded)
    if (type === "RECEIVED" || type === "REFUND") {
      const verb = type === "RECEIVED" ? "received" : "refunded";
      await notify(
        dep.tenant_id,
        "DEPOSIT",
        `Deposit ${verb}`,
        `KES ${amount.toLocaleString()} has been ${verb} on your security deposit.`,
        "security_deposits",
        depositId,
      );
    }

    res.status(201).json({
      data: {
        transactionId: insertRes.insertId,
        depositId,
        type,
        amount,
        date: transactionDate,
        balanceBefore: balance,
        balanceAfter: newBalance,
        reference,
        notes,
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
/* GET /api/v1/deposits/:id/balance                                  */
/* Lightweight balance-only check (used by payments UI)              */
/* ================================================================ */
export const getDepositBalance = asyncHandler(async (req, res) => {
  const depositId = Number(req.params.id);
  if (!Number.isInteger(depositId) || depositId <= 0)
    throw new AppError(400, "Invalid deposit id");

  const [dep] = await query(
    `SELECT sd.deposit_id, sd.required_amount, pr.landlord_id, l.tenant_id
       FROM security_deposits sd
       JOIN leases l ON l.lease_id = sd.lease_id
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE sd.deposit_id = ?`,
    [depositId],
  );
  if (!dep) throw new AppError(404, "Deposit not found");

  if (req.user.role === "LANDLORD" && dep.landlord_id !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && dep.tenant_id !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  const conn = await pool.getConnection();
  try {
    const { credits, debits, balance } = await computeBalance(conn, depositId);
    const required = Number(dep.required_amount);
    res.json({
      data: {
        depositId,
        requiredAmount: required,
        receivedAmount: credits - debits,
        shortfall: Math.max(0, required - (credits - debits)),
        credits,
        debits,
        balance,
        status:
          credits - debits <= 0
            ? "UNPAID"
            : credits - debits < required
              ? "PARTIAL"
              : "PAID",
      },
    });
  } finally {
    conn.release();
  }
});

/* ================================================================ */
/* GET /api/v1/deposits/by-lease/:leaseId                            */
/* Convenience endpoint — tenant checks deposit via lease id         */
/* ================================================================ */
export const getDepositByLease = asyncHandler(async (req, res) => {
  const leaseId = Number(req.params.leaseId);
  if (!Number.isInteger(leaseId) || leaseId <= 0)
    throw new AppError(400, "Invalid lease id");

  const [dep] = await query(
    `SELECT deposit_id FROM security_deposits WHERE lease_id = ?`,
    [leaseId],
  );
  if (!dep) {
    return res.json({ data: null }); // no deposit yet — valid state
  }
  req.params.id = String(dep.deposit_id);
  return getDeposit(req, res, (e) => {
    throw e;
  });
});
