// controllers/mpesaController.js
import crypto from "node:crypto";
import { query, pool } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";
import { autoAllocate } from "../services/allocationService.js";
import { stkPush, stkQuery, normalizePhone } from "../services/mpesaService.js";

/* ---------------- POST /api/v1/mpesa/stkpush  (TENANT) ---------------- */
export const initiateStkPush = asyncHandler(async (req, res) => {
  const { amount, phone } = req.body || {};
  if (!amount || Number(amount) <= 0)
    throw new AppError(400, "amount must be a positive number");
  const normalized = normalizePhone(phone || req.user.phone);
  if (!normalized)
    throw new AppError(400, "A valid Kenyan phone number is required");

  // Tenant must have an active lease (same rule as maintenance)
  const [[lease]] = await query(
    `SELECT l.lease_id, l.unit_id, pr.landlord_id, pr.property_name, un.unit_number
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE l.tenant_id = ? AND l.lease_status = 'ACTIVE'
      LIMIT 1`,
    [req.user.userId],
  );
  if (!lease)
    throw new AppError(409, "You have no active lease — cannot pay rent");

  // Create a PENDING payment row first (so callback/query has a target)
  const idemKey = `stk-${req.user.userId}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const [payRes] = await query(
    `INSERT INTO payments
       (lease_id, recorded_by, amount, payment_method, transaction_reference,
        payment_date, status, idempotency_key)
     VALUES (?, ?, ?, 'MPESA', NULL, NOW(), 'PENDING', ?)`,
    [lease.lease_id, req.user.userId, Number(amount), idemKey],
  );
  const paymentId = payRes.insertId;

  let stk;
  try {
    stk = await stkPush({
      phone: normalized,
      amount: Number(amount),
      accountReference: `LEASE-${lease.lease_id}`,
      description: `Rent ${lease.property_name} ${lease.unit_number}`,
    });
  } catch (err) {
    await query(
      `UPDATE payments SET status = 'REVERSED', notes = ? WHERE payment_id = ?`,
      [`STK initiation failed: ${err.message}`, paymentId],
    );
    throw new AppError(502, err.message);
  }

  if (String(stk.ResponseCode) !== "0") {
    await query(
      `UPDATE payments SET status = 'REVERSED', notes = ? WHERE payment_id = ?`,
      [`STK rejected: ${stk.ResponseDescription || "unknown"}`, paymentId],
    );
    throw new AppError(502, stk.ResponseDescription || "STK Push rejected");
  }

  await query(
    `INSERT INTO mpesa_stk_requests
       (checkout_request_id, merchant_request_id, payment_id, lease_id,
        tenant_id, phone, amount, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING')`,
    [
      stk.CheckoutRequestID,
      stk.MerchantRequestID || null,
      paymentId,
      lease.lease_id,
      req.user.userId,
      normalized,
      Number(amount),
    ],
  );
  await query(
    `UPDATE payments SET transaction_reference = ? WHERE payment_id = ?`,
    [stk.CheckoutRequestID, paymentId],
  );

  await log(
    req.user.userId,
    "MPESA_STK_INITIATE",
    "payments",
    paymentId,
    JSON.stringify({ amount, phone: normalized }),
  );

  res.status(201).json({
    data: {
      paymentId,
      checkoutRequestId: stk.CheckoutRequestID,
      amount: Number(amount),
      phone: normalized,
    },
  });
});

/* ---------------- POST /api/v1/mpesa/callback/:token  (public) ---------------- */
export const mpesaCallback = asyncHandler(async (req, res) => {
  const expected = process.env.MPESA_CALLBACK_TOKEN || "";
  const provided = req.params.token || "";
  // constant-time compare
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    // Do NOT 401 — Daraja retries; just drop silently
    return res.status(200).send("ok");
  }

  const body = req.body || {};
  const cb = body.Body?.stkCallback;
  if (!cb) return res.status(200).send("ok");

  const checkoutId = cb.CheckoutRequestID || "";
  const resultCode = Number(cb.ResultCode ?? -1);
  const receipt =
    cb.CallbackMetadata?.Item?.find((i) => i.Name === "MpesaReceiptNumber")
      ?.Value || "";
  const amount =
    cb.CallbackMetadata?.Item?.find((i) => i.Name === "Amount")?.Value ?? null;

  // Persist raw event with dedup key (at-least-once delivery)
  try {
    await query(
      `INSERT INTO mpesa_callback_events
         (checkout_request_id, result_code, receipt, raw_body)
       VALUES (?, ?, ?, ?)`,
      [checkoutId, resultCode, String(receipt), JSON.stringify(body)],
    );
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(200).send("ok"); // duplicate redelivery — ACK, ignore
    }
    console.error("[mpesa callback] persist failed:", err.message);
  }

  // Settle asynchronously — do not block the ACK
  setImmediate(() =>
    settleStk(checkoutId, resultCode, receipt, amount).catch((e) =>
      console.error("[mpesa settle] failed:", e.message),
    ),
  );

  res.status(200).send("ok");
});

/* ---------------- GET /api/v1/mpesa/status/:paymentId ---------------- */
export const getMpesaStatus = asyncHandler(async (req, res) => {
  const paymentId = Number(req.params.paymentId);
  if (!Number.isInteger(paymentId) || paymentId <= 0)
    throw new AppError(400, "Invalid payment id");

  const [[payment]] = await query(
    `SELECT p.payment_id, p.lease_id, p.recorded_by, p.amount, p.status,
            p.transaction_reference, l.tenant_id, pr.landlord_id
       FROM payments p
       JOIN leases l ON l.lease_id = p.lease_id
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE p.payment_id = ?`,
    [paymentId],
  );
  if (!payment) throw new AppError(404, "Payment not found");
  if (req.user.role === "TENANT" && payment.tenant_id !== req.user.userId)
    throw new AppError(403, "Forbidden");
  if (req.user.role === "LANDLORD" && payment.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");

  let stk = null;
  if (
    payment.payment_method === "MPESA" ||
    payment.transaction_reference?.startsWith("ws_")
  ) {
    const [[row]] = await query(
      `SELECT * FROM mpesa_stk_requests WHERE payment_id = ? ORDER BY id DESC LIMIT 1`,
      [paymentId],
    );
    stk = row || null;
  }

  // If still PENDING, query Daraja directly (settlement control)
  if (payment.status === "PENDING" && stk?.checkout_request_id) {
    try {
      const q = await stkQuery({ checkoutRequestId: stk.checkout_request_id });
      const rc = Number(q.ResultCode ?? -1);
      if (rc === 0) {
        const receipt =
          q.CallbackMetadata?.Item?.find((i) => i.Name === "MpesaReceiptNumber")
            ?.Value ||
          stk.mpesa_receipt ||
          "";
        await settleStk(stk.checkout_request_id, 0, receipt, null);
      } else if (rc > 0) {
        await markStkFailed(
          stk.checkout_request_id,
          rc,
          q.ResultDesc || "STK failed",
        );
      }
      // rc < 0 or no ResultCode → still processing; leave PENDING
    } catch (err) {
      console.error("[mpesa status] query failed:", err.message);
    }
  }

  const [[fresh]] = await query(
    `SELECT payment_id, status, transaction_reference FROM payments WHERE payment_id = ?`,
    [paymentId],
  );
  res.json({
    data: {
      paymentId,
      status: fresh.status,
      transactionReference: fresh.transaction_reference,
    },
  });
});

/* ---------------- settlement worker ---------------- */
async function settleStk(checkoutId, resultCode, receipt, amountFromCallback) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [stkRows] = await conn.execute(
      `SELECT * FROM mpesa_stk_requests WHERE checkout_request_id = ? FOR UPDATE`,
      [checkoutId],
    );
    const stk = stkRows[0];
    if (!stk) {
      await conn.rollback();
      return;
    }
    if (stk.status === "SUCCESS" || stk.status === "FAILED") {
      await conn.rollback();
      return; // already settled — idempotent
    }

    // Query Daraja directly — callback body is unsigned; only STK Query is trusted
    let q;
    try {
      q = await stkQuery({ checkoutRequestId: checkoutId });
    } catch (err) {
      // Cannot verify — leave PENDING, do not auto-fail (money may have moved)
      console.error("[mpesa settle] stkQuery failed:", err.message);
      await conn.rollback();
      return;
    }
    const rc = Number(q.ResultCode ?? -1);
    if (rc !== 0) {
      await conn.execute(
        `UPDATE mpesa_stk_requests
            SET status = 'FAILED', result_code = ?, result_desc = ?, settled_at = NOW()
          WHERE id = ?`,
        [rc, q.ResultDesc || "Failed", stk.id],
      );
      await conn.execute(
        `UPDATE payments SET status = 'REVERSED', notes = CONCAT(COALESCE(notes,''), ?) WHERE payment_id = ?`,
        [`\n[MPESA FAILED] ${q.ResultDesc || rc}`, stk.payment_id],
      );
      await conn.commit();
      return;
    }

    // Success — validate amount against what we stored
    const callbackAmount = Number(amountFromCallback ?? q.Amount ?? 0);
    if (callbackAmount && callbackAmount !== Number(stk.amount)) {
      await conn.execute(
        `UPDATE mpesa_stk_requests SET status = 'FAILED', result_code = ?, result_desc = ?, settled_at = NOW() WHERE id = ?`,
        [
          rc,
          `Amount mismatch: expected ${stk.amount}, got ${callbackAmount}`,
          stk.id,
        ],
      );
      await conn.execute(
        `UPDATE payments SET status = 'REVERSED', notes = CONCAT(COALESCE(notes,''), ?) WHERE payment_id = ?`,
        [
          `\n[MPESA AMOUNT MISMATCH] expected ${stk.amount}, got ${callbackAmount}`,
          stk.payment_id,
        ],
      );
      await conn.commit();
      return;
    }

    // Confirm payment
    await conn.execute(
      `UPDATE payments
          SET status = 'CONFIRMED', transaction_reference = ?, payment_date = NOW()
        WHERE payment_id = ?`,
      [receipt || stk.mpesa_receipt || checkoutId, stk.payment_id],
    );
    await conn.execute(
      `UPDATE mpesa_stk_requests
          SET status = 'SUCCESS', result_code = 0, mpesa_receipt = ?, settled_at = NOW()
        WHERE id = ?`,
      [receipt || null, stk.id],
    );

    // Auto-allocate
    await autoAllocate(conn, stk.payment_id, stk.lease_id, Number(stk.amount));

    await conn.commit();

    // Post-commit side effects (fire-and-forget)
    await log(
      stk.tenant_id,
      "MPESA_STK_SUCCESS",
      "payments",
      stk.payment_id,
      JSON.stringify({ receipt }),
    );
    await notify(
      stk.tenant_id,
      "PAYMENT",
      "M-Pesa payment confirmed",
      `KES ${Number(stk.amount).toLocaleString()} received (${receipt || "receipt pending"}).`,
      "payments",
      stk.payment_id,
    );
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function markStkFailed(checkoutId, code, desc) {
  await query(
    `UPDATE mpesa_stk_requests SET status = 'FAILED', result_code = ?, result_desc = ?, settled_at = NOW() WHERE checkout_request_id = ? AND status = 'PENDING'`,
    [code, desc || "Failed", checkoutId],
  );
  const [[stk]] = await query(
    `SELECT payment_id FROM mpesa_stk_requests WHERE checkout_request_id = ? LIMIT 1`,
    [checkoutId],
  );
  if (stk) {
    await query(
      `UPDATE payments SET status = 'REVERSED', notes = CONCAT(COALESCE(notes,''), ?) WHERE payment_id = ?`,
      [`\n[MPESA FAILED] ${desc || code}`, stk.payment_id],
    );
  }
}
