// controllers/paymentController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";
import {
  autoAllocate,
  reverseAllocations,
} from "../services/allocationService.js";

const PAYMENT_SELECT = `
  p.payment_id            AS paymentId,
  p.lease_id              AS leaseId,
  p.recorded_by           AS recordedBy,
  p.amount,
  p.payment_method        AS paymentMethod,
  p.transaction_reference AS transactionReference,
  p.payment_date          AS paymentDate,
  p.notes,
  p.status,
  p.created_at            AS createdAt,
  r.full_name             AS recordedByName,
  u.user_id               AS tenantId,
  u.full_name             AS tenantName,
  un.unit_number          AS unitNumber,
  pr.property_id          AS propertyId,
  pr.property_name        AS propertyName,
  pr.landlord_id          AS landlordId,
  COALESCE((SELECT SUM(pa.amount_allocated)
              FROM payment_allocations pa
             WHERE pa.payment_id = p.payment_id), 0) AS allocatedAmount
`;

const PAYMENT_JOINS = `
  FROM payments p
  JOIN leases l      ON l.lease_id = p.lease_id
  JOIN users  u      ON u.user_id = l.tenant_id
  JOIN users  r      ON r.user_id = p.recorded_by
  JOIN units  un     ON un.unit_id = l.unit_id
  JOIN properties pr ON pr.property_id = un.property_id
`;

/* ================================================================ */
/* GET /api/v1/payments                                              */
/* Landlord: all payments on own properties                          */
/* Tenant:   own payments                                            */
/* Filters: ?leaseId= &status= &method= &from= &to=                  */
/* ================================================================ */
export const listPayments = asyncHandler(async (req, res) => {
  const { leaseId, status, method, from, to } = req.query;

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
    where.push("p.lease_id = ?");
    params.push(Number(leaseId));
  }
  if (status) {
    where.push("p.status = ?");
    params.push(status);
  }
  if (method) {
    where.push("p.payment_method = ?");
    params.push(method);
  }
  if (from) {
    where.push("DATE(p.payment_date) >= ?");
    params.push(from);
  }
  if (to) {
    where.push("DATE(p.payment_date) <= ?");
    params.push(to);
  }

  const [rows] = await query(
    `SELECT ${PAYMENT_SELECT} ${PAYMENT_JOINS}
      WHERE ${where.join(" AND ")}
      ORDER BY p.payment_date DESC, p.payment_id DESC`,
    params,
  );

  const data = rows.map((p) => ({
    ...p,
    amount: Number(p.amount),
    allocatedAmount: Number(p.allocatedAmount),
    unallocatedAmount: Number(p.amount) - Number(p.allocatedAmount),
  }));

  res.json({ data });
});

/* ================================================================ */
/* GET /api/v1/payments/:id                                          */
/* Full detail including allocation breakdown                        */
/* ================================================================ */
export const getPayment = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid payment id");

  const [payment] = await query(
    `SELECT ${PAYMENT_SELECT} ${PAYMENT_JOINS} WHERE p.payment_id = ?`,
    [id],
  );
  if (!payment) throw new AppError(404, "Payment not found");

  if (req.user.role === "LANDLORD" && payment.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && payment.tenantId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  const [allocations] = await query(
    `SELECT pa.allocation_id     AS allocationId,
            pa.charge_id         AS chargeId,
            pa.amount_allocated  AS amountAllocated,
            rc.period_start      AS periodStart,
            rc.period_end        AS periodEnd,
            rc.due_date          AS dueDate,
            rc.amount            AS chargeAmount,
            rc.description       AS chargeDescription
       FROM payment_allocations pa
       JOIN rent_charges rc ON rc.charge_id = pa.charge_id
      WHERE pa.payment_id = ?
      ORDER BY rc.due_date ASC`,
    [id],
  );

  res.json({
    data: {
      ...payment,
      amount: Number(payment.amount),
      allocatedAmount: Number(payment.allocatedAmount),
      unallocatedAmount:
        Number(payment.amount) - Number(payment.allocatedAmount),
      allocations,
    },
  });
});

/* ================================================================ */
/* POST /api/v1/payments              (LANDLORD only)               */
/* body: { leaseId, amount, paymentMethod, transactionReference?,   */
/*         paymentDate?, notes?, autoAllocate?=true }               */
/* ================================================================ */
export const createPayment = asyncHandler(async (req, res) => {
  const {
    leaseId,
    amount,
    paymentMethod,
    transactionReference = null,
    paymentDate = null,
    notes = null,
    autoAllocate: shouldAutoAllocate = true,
    idempotencyKey = null,
  } = req.body;

  if (!Number.isInteger(Number(leaseId)) || Number(leaseId) <= 0)
    throw new AppError(400, "leaseId is required");
  if (typeof amount !== "number" || amount <= 0)
    throw new AppError(400, "amount must be a positive number");
  if (!["CASH", "MPESA", "BANK", "OTHER"].includes(paymentMethod))
    throw new AppError(
      400,
      "paymentMethod must be CASH, MPESA, BANK, or OTHER",
    );

  // Idempotency check — return the original payment if this key was already used
  if (idempotencyKey) {
    const [[existing]] = await query(
      `SELECT payment_id FROM payments WHERE idempotency_key = ? LIMIT 1`,
      [idempotencyKey],
    );
    if (existing) {
      return res.status(200).json({
        data: { paymentId: existing.payment_id, idempotent: true },
      });
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock lease + verify ownership
    const [leaseRows] = await conn.execute(
      `SELECT l.lease_id, l.lease_status, l.tenant_id, pr.landlord_id
         FROM leases l
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties pr ON pr.property_id = un.property_id
        WHERE l.lease_id = ?
        FOR UPDATE`,
      [Number(leaseId)],
    );
    if (!leaseRows.length) throw new AppError(404, "Lease not found");
    const lease = leaseRows[0];
    if (lease.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (
      lease.lease_status === "TERMINATED" ||
      lease.lease_status === "COMPLETED"
    ) {
      throw new AppError(
        409,
        `Cannot record payment for a ${lease.lease_status} lease`,
      );
    }

    const paidAt = paymentDate ? new Date(paymentDate) : new Date();

    const [insRes] = await conn.execute(
      `INSERT INTO payments
         (lease_id, recorded_by, amount, payment_method, transaction_reference,
          payment_date, notes, status, idempotency_key)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?)`,
      [
        lease.lease_id,
        req.user.userId,
        amount,
        paymentMethod,
        transactionReference,
        paidAt,
        notes,
        idempotencyKey,
      ],
    );
    const paymentId = insRes.insertId;

    let allocations = [];
    if (shouldAutoAllocate) {
      allocations = await autoAllocate(conn, paymentId, lease.lease_id, amount);
    }

    await conn.commit();

    await log(
      req.user.userId,
      "CREATE_PAYMENT",
      "payments",
      paymentId,
      JSON.stringify({
        leaseId: lease.lease_id,
        amount,
        method: paymentMethod,
        allocated: allocations.length,
      }),
    );

    const allocatedTotal = allocations.reduce(
      (s, a) => s + a.amountAllocated,
      0,
    );
    await notify(
      lease.tenant_id,
      "PAYMENT",
      "Payment received",
      `KES ${amount.toLocaleString()} received. Applied to outstanding rent: KES ${allocatedTotal.toLocaleString()}.`,
      "payments",
      paymentId,
    );

    res.status(201).json({
      data: {
        paymentId,
        leaseId: lease.lease_id,
        amount,
        paymentMethod,
        transactionReference,
        paymentDate: paidAt,
        status: "CONFIRMED",
        allocatedAmount: allocatedTotal,
        unallocatedAmount: amount - allocatedTotal,
        allocations,
      },
    });
  } catch (err) {
    await conn.rollback();

    // Friendly duplicate errors — distinguish reference vs idempotency key
    if (err.code === "ER_DUP_ENTRY") {
      const msg = String(err.sqlMessage || err.message || "");
      if (msg.includes("uq_payment_idem") || msg.includes("idempotency")) {
        // Race: two requests with the same idempotencyKey arrived together —
        // one committed, one failed on the unique index. Return the winner.
        if (idempotencyKey) {
          const [[existing]] = await query(
            `SELECT payment_id FROM payments WHERE idempotency_key = ? LIMIT 1`,
            [idempotencyKey],
          );
          if (existing) {
            return res.status(200).json({
              data: { paymentId: existing.payment_id, idempotent: true },
            });
          }
        }
        throw new AppError(
          409,
          "Duplicate idempotency key",
          "DUPLICATE_IDEMPOTENCY_KEY",
        );
      }
      throw new AppError(
        409,
        "transactionReference already exists",
        "DUPLICATE_REFERENCE",
      );
    }
    throw err;
  } finally {
    conn.release();
  }
});
/* ================================================================ */
/* POST /api/v1/payments/:id/allocate      (LANDLORD only)          */
/* Manually allocate more of an existing payment to specific charges */
/* body: { allocations: [{ chargeId, amount }] }                     */
/* ================================================================ */
export const allocatePayment = asyncHandler(async (req, res) => {
  const paymentId = Number(req.params.id);
  if (!Number.isInteger(paymentId) || paymentId <= 0)
    throw new AppError(400, "Invalid payment id");

  const { allocations } = req.body;
  if (!Array.isArray(allocations) || !allocations.length) {
    throw new AppError(400, "allocations must be a non-empty array");
  }
  for (const a of allocations) {
    if (!Number.isInteger(Number(a.chargeId)) || Number(a.chargeId) <= 0)
      throw new AppError(400, "each allocation needs a valid chargeId");
    if (typeof a.amount !== "number" || a.amount <= 0)
      throw new AppError(400, "each allocation needs a positive amount");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock payment
    const [payRows] = await conn.execute(
      `SELECT p.payment_id, p.amount, p.status, p.lease_id, pr.landlord_id
         FROM payments p
         JOIN leases l ON l.lease_id = p.lease_id
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties pr ON pr.property_id = un.property_id
        WHERE p.payment_id = ?
        FOR UPDATE`,
      [paymentId],
    );
    if (!payRows.length) throw new AppError(404, "Payment not found");
    const payment = payRows[0];
    if (payment.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (payment.status !== "CONFIRMED") {
      throw new AppError(
        409,
        `Cannot allocate against a ${payment.status} payment`,
      );
    }

    // Current allocation total on this payment
    const [sumRows] = await conn.execute(
      `SELECT COALESCE(SUM(amount_allocated), 0) AS allocated
         FROM payment_allocations WHERE payment_id = ?`,
      [paymentId],
    );
    const alreadyAllocated = Number(sumRows[0].allocated);
    const available = Number(payment.amount) - alreadyAllocated;

    const totalRequested = allocations.reduce((s, a) => s + a.amount, 0);
    if (totalRequested > available) {
      throw new AppError(
        409,
        `Allocation total ${totalRequested} exceeds payment's unallocated balance ${available}`,
        "ALLOCATION_EXCEEDS_PAYMENT",
      );
    }

    const created = [];
    for (const a of allocations) {
      // Lock charge + verify it belongs to same lease
      const [chargeRows] = await conn.execute(
        `SELECT rc.charge_id, rc.amount,
                COALESCE(SUM(pa.amount_allocated), 0) AS allocated
           FROM rent_charges rc
           LEFT JOIN payment_allocations pa ON pa.charge_id = rc.charge_id
          WHERE rc.charge_id = ? AND rc.lease_id = ?
          GROUP BY rc.charge_id
          FOR UPDATE`,
        [Number(a.chargeId), payment.lease_id],
      );
      if (!chargeRows.length) {
        throw new AppError(404, `Charge ${a.chargeId} not found on this lease`);
      }
      const charge = chargeRows[0];
      const chargeBalance = Number(charge.amount) - Number(charge.allocated);

      if (a.amount > chargeBalance) {
        throw new AppError(
          409,
          `Allocation ${a.amount} exceeds charge ${a.chargeId} balance ${chargeBalance}`,
          "ALLOCATION_EXCEEDS_CHARGE",
        );
      }

      const [insRes] = await conn.execute(
        `INSERT INTO payment_allocations (payment_id, charge_id, amount_allocated)
         VALUES (?, ?, ?)`,
        [paymentId, Number(a.chargeId), a.amount],
      );
      created.push({
        allocationId: insRes.insertId,
        chargeId: Number(a.chargeId),
        amountAllocated: a.amount,
      });
    }

    await conn.commit();

    await log(
      req.user.userId,
      "ALLOCATE_PAYMENT",
      "payment_allocations",
      paymentId,
      JSON.stringify({ allocations: created }),
    );

    res.json({
      data: {
        paymentId,
        allocatedNow: totalRequested,
        totalAllocated: alreadyAllocated + totalRequested,
        remainingUnallocated: available - totalRequested,
        allocations: created,
      },
    });
  } catch (err) {
    await conn.rollback();
    if (err.code === "ER_DUP_ENTRY") {
      throw new AppError(
        409,
        "Duplicate allocation for the same charge",
        "DUPLICATE_ALLOCATION",
      );
    }
    throw err;
  } finally {
    conn.release();
  }
});

/* ================================================================ */
/* POST /api/v1/payments/:id/reverse       (LANDLORD only)          */
/* Marks payment REVERSED and frees all allocations.                */
/* body: { reason? }                                                */
/* ================================================================ */
export const reversePayment = asyncHandler(async (req, res) => {
  const paymentId = Number(req.params.id);
  if (!Number.isInteger(paymentId) || paymentId <= 0)
    throw new AppError(400, "Invalid payment id");

  const { reason = null } = req.body || {};

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [payRows] = await conn.execute(
      `SELECT p.payment_id, p.amount, p.status, p.lease_id, p.notes,
              l.tenant_id, pr.landlord_id
         FROM payments p
         JOIN leases l ON l.lease_id = p.lease_id
         JOIN units un ON un.unit_id = l.unit_id
         JOIN properties pr ON pr.property_id = un.property_id
        WHERE p.payment_id = ?
        FOR UPDATE`,
      [paymentId],
    );
    if (!payRows.length) throw new AppError(404, "Payment not found");
    const payment = payRows[0];
    if (payment.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (payment.status !== "CONFIRMED") {
      throw new AppError(
        409,
        `Only CONFIRMED payments can be reversed (current: ${payment.status})`,
      );
    }

    const freed = await reverseAllocations(conn, paymentId);
    await conn.execute(
      `UPDATE payments
      SET status = 'REVERSED',
          reversed_by = ?,
          reversed_at = NOW(),
          notes = CONCAT(COALESCE(notes, ''), IF(? IS NULL, '', CONCAT('\n[REVERSED] ', ?)))
    WHERE payment_id = ?`,
      [req.user.userId, reason, reason, paymentId],
    );

    await conn.commit();

    await log(
      req.user.userId,
      "REVERSE_PAYMENT",
      "payments",
      paymentId,
      JSON.stringify({ reason, freedAllocations: freed }),
    );

    await notify(
      payment.tenant_id,
      "PAYMENT",
      "Payment reversed",
      `A payment of KES ${Number(payment.amount).toLocaleString()} was reversed.${reason ? " Reason: " + reason : ""}`,
      "payments",
      paymentId,
    );

    res.json({
      data: {
        paymentId,
        status: "REVERSED",
        freedAllocations: freed,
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
/* GET /api/v1/payments/leases/:leaseId/balance                      */
/* Convenience — current outstanding balance on a lease              */
/* (also served by lease detail, but useful standalone)              */
/* ================================================================ */
export const getLeaseBalance = asyncHandler(async (req, res) => {
  const leaseId = Number(req.params.leaseId);
  if (!Number.isInteger(leaseId) || leaseId <= 0)
    throw new AppError(400, "Invalid lease id");

  // Access check
  const [lease] = await query(
    `SELECT l.lease_id, l.tenant_id, pr.landlord_id
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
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

  const [summary] = await query(
    `SELECT
       COALESCE((SELECT SUM(rc.amount) FROM rent_charges rc WHERE rc.lease_id = ?), 0) AS totalCharged,
       COALESCE((SELECT SUM(pa.amount_allocated)
                   FROM payment_allocations pa
                   JOIN payments p ON p.payment_id = pa.payment_id
                  WHERE p.lease_id = ? AND p.status = 'CONFIRMED'), 0) AS totalAllocated,
       COALESCE((SELECT SUM(p.amount) FROM payments p
                  WHERE p.lease_id = ? AND p.status = 'CONFIRMED'), 0) AS totalPaid,
       COALESCE((SELECT SUM(p.amount)
                   FROM payments p
                  WHERE p.lease_id = ? AND p.status = 'CONFIRMED'
                    AND NOT EXISTS (SELECT 1 FROM payment_allocations pa WHERE pa.payment_id = p.payment_id)), 0)
         AS unallocatedCash`,
    [leaseId, leaseId, leaseId, leaseId],
  );

  const totalCharged = Number(summary.totalCharged);
  const totalAllocated = Number(summary.totalAllocated);
  const outstanding = Math.max(0, totalCharged - totalAllocated);

  res.json({
    data: {
      leaseId,
      totalCharged,
      totalAllocated,
      totalPaid: Number(summary.totalPaid),
      unallocatedCash: Number(summary.unallocatedCash),
      outstanding,
    },
  });
});
