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

/* ---------------- POST /api/v1/mpesa/callback  (public) ---------------- */
export const mpesaCallback = asyncHandler(async (req, res) => {
  const body = req.body || {};
  const cb = body.Body?.stkCallback;

  // Always ACK 200 to Daraja — non-2xx triggers retries for 30 min.
  if (!cb || !cb.CheckoutRequestID) {
    return res.status(200).send("ok");
  }

  const checkoutId = String(cb.CheckoutRequestID);
  const resultCode = Number(cb.ResultCode ?? -1);
  const receipt =
    cb.CallbackMetadata?.Item?.find((i) => i.Name === "MpesaReceiptNumber")
      ?.Value ?? "";
  const amount =
    cb.CallbackMetadata?.Item?.find((i) => i.Name === "Amount")?.Value ?? null;

  // Persist raw event with dedup key (at-least-once delivery).
  try {
    await query(
      `INSERT INTO mpesa_callback_events
         (checkout_request_id, result_code, receipt, raw_body)
       VALUES (?, ?, ?, ?)`,
      [checkoutId, resultCode, String(receipt || ""), JSON.stringify(body)],
    );
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      return res.status(200).send("ok"); // duplicate redelivery — ignore
    }
    console.error("[mpesa callback] persist failed:", err.message);
  }

  // Settle asynchronously — never block the ACK. settleStk re-queries Daraja
  // (stkQuery) so the unsigned callback body is never trusted for settlement.
  setImmediate(() =>
    settleStk(checkoutId, resultCode, receipt, amount, true).catch((e) =>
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
            p.payment_method, p.transaction_reference, l.tenant_id, pr.landlord_id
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
  if (payment.payment_method === "MPESA") {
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

      // Daraja ResultCodes:
      //   0    → success
      //   1037 → "Transaction in progress" — customer hasn't completed the prompt yet.
      //           MUST stay PENDING — the next poll will check again.
      //   1032 → "Request cancelled by user" — terminal failure
      //   1    → "Insufficient funds" / other failure — terminal
      //   < 0 or missing → query not yet resolved — stay PENDING
      if (rc === 0) {
        const receipt =
          q.CallbackMetadata?.Item?.find((i) => i.Name === "MpesaReceiptNumber")
            ?.Value ||
          stk.mpesa_receipt ||
          "";
        await settleStk(stk.checkout_request_id, 0, receipt, null);
        // } else if (rc > 0 && rc !== 1037) {
        //   await markStkFailed(
        //     stk.checkout_request_id,
        //     rc,
        //     q.ResultDesc || "STK failed",
        //   );
      }
      // rc === 1037, rc < 0, or missing ResultCode → still processing; leave PENDING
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
async function settleStk(
  checkoutId,
  resultCode,
  receipt,
  amountFromCallback,
  fromCallback = false,
) {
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
      return;
    }

    // Determine terminal state:
    //   - fromCallback: trust the callback's ResultCode directly (it's Safaricom's
    //     own terminal signal). No re-query needed.
    //   - from poll (rc === 0 was already confirmed by stkQuery): confirm.
    let confirmed = false;
    let failed = false;

    if (fromCallback) {
      if (resultCode === 0 && receipt) {
        confirmed = true;
      } else if (resultCode === 0 && !receipt) {
        // Callback says success but no receipt — re-query to get the receipt or
        // confirm the state.
        try {
          const q = await stkQuery({ checkoutRequestId: checkoutId });
          const rc = Number(q.ResultCode ?? -1);
          if (rc === 0) confirmed = true;
          else if (rc > 0 && rc !== 1037) failed = true;
          else {
            await conn.rollback();
            return;
          } // still pending
        } catch (err) {
          console.error("[mpesa settle] stkQuery failed:", err.message);
          await conn.rollback();
          return;
        }
      } else {
        // Callback carried a non-zero ResultCode → terminal failure (including
        // 1037 = user timed out / unreachable). Do NOT re-query to override —
        // the callback is authoritative.
        failed = true;
      }
    } else {
      // Called from the poll's rc === 0 path — already verified success by stkQuery.
      confirmed = true;
    }

    if (failed) {
      await conn.execute(
        `UPDATE mpesa_stk_requests
            SET status = 'FAILED', result_code = ?, result_desc = ?, settled_at = NOW()
          WHERE id = ?`,
        [resultCode, "STK failed", stk.id],
      );
      await conn.execute(
        `UPDATE payments SET status = 'REVERSED', notes = CONCAT(COALESCE(notes,''), ?) WHERE payment_id = ?`,
        [`\n[MPESA FAILED] code ${resultCode}`, stk.payment_id],
      );
      await conn.commit();
      return;
    }

    // Confirmed — sanity-check amount if the callback carried one
    const callbackAmount = Number(amountFromCallback ?? 0);
    if (callbackAmount && callbackAmount !== Number(stk.amount)) {
      await conn.execute(
        `UPDATE mpesa_stk_requests SET status = 'FAILED', result_code = ?, result_desc = ?, settled_at = NOW() WHERE id = ?`,
        [
          resultCode,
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
      `UPDATE payments SET status = 'CONFIRMED', transaction_reference = ?, payment_date = NOW() WHERE payment_id = ?`,
      [receipt || stk.mpesa_receipt || checkoutId, stk.payment_id],
    );
    await conn.execute(
      `UPDATE mpesa_stk_requests SET status = 'SUCCESS', result_code = 0, mpesa_receipt = ?, settled_at = NOW() WHERE id = ?`,
      [receipt || null, stk.id],
    );
    await autoAllocate(conn, stk.payment_id, stk.lease_id, Number(stk.amount));
    await conn.commit();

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
