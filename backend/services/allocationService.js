// services/allocationService.js

/**
 * Allocate a payment against charges, oldest-due first.
 * Must be called inside a transaction with the payment and lease already
 * locked (`FOR UPDATE`). Returns allocation records created.
 *
 * @param {Connection} conn           mysql2 connection (in transaction)
 * @param {number} paymentId
 * @param {number} leaseId
 * @param {number} amount             how much of the payment to allocate
 * @returns {Promise<Array<{allocationId,chargeId,amountAllocated}>>}
 */
export async function autoAllocate(conn, paymentId, leaseId, amount) {
  let remaining = Number(amount);
  if (remaining <= 0) return [];

  // Allocate against charges that still have a balance, oldest due first
  const [charges] = await conn.execute(
    `SELECT rc.charge_id,
            rc.due_date,
            rc.amount,
            COALESCE(SUM(pa.amount_allocated), 0) AS allocated
       FROM rent_charges rc
       LEFT JOIN payment_allocations pa ON pa.charge_id = rc.charge_id
      WHERE rc.lease_id = ?
      GROUP BY rc.charge_id
      HAVING (rc.amount - COALESCE(SUM(pa.amount_allocated), 0)) > 0
      ORDER BY rc.due_date ASC, rc.charge_id ASC
      FOR UPDATE`,
    [leaseId],
  );

  const created = [];
  for (const c of charges) {
    if (remaining <= 0) break;
    const balance = Number(c.amount) - Number(c.allocated);
    const alloc = Math.min(remaining, balance);
    if (alloc <= 0) continue;

    const [res] = await conn.execute(
      `INSERT INTO payment_allocations (payment_id, charge_id, amount_allocated)
       VALUES (?, ?, ?)`,
      [paymentId, c.charge_id, alloc],
    );
    created.push({
      allocationId: res.insertId,
      chargeId: c.charge_id,
      amountAllocated: alloc,
    });
    remaining -= alloc;
  }

  return created;
}

/**
 * Reverse all allocations on a payment (used when reversing a payment).
 * Returns the total amount freed.
 */
export async function reverseAllocations(conn, paymentId) {
  const [rows] = await conn.execute(
    `SELECT charge_id, amount_allocated FROM payment_allocations WHERE payment_id = ?`,
    [paymentId],
  );
  if (!rows.length) return 0;
  const total = rows.reduce((s, r) => s + Number(r.amount_allocated), 0);
  await conn.execute(`DELETE FROM payment_allocations WHERE payment_id = ?`, [
    paymentId,
  ]);
  return total;
}
