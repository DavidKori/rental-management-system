// jobs/expireLeases.job.js
import { query } from "../config/db.js";
import { notify } from "../services/notificationService.js";

export async function expireLeases() {
  const today = new Date().toISOString().slice(0, 10);

  const expired = await query(
    `SELECT lease_id, tenant_id, unit_id
       FROM leases
      WHERE lease_status = 'ACTIVE' AND end_date < ?`,
    [today],
  );

  let completed = 0;

  for (const l of expired) {
    try {
      await query(
        `UPDATE leases SET lease_status = 'COMPLETED' WHERE lease_id = ?`,
        [l.lease_id],
      );

      // Free the unit only if no other active lease exists on it
      await query(
        `UPDATE units
            SET status = 'UNOCCUPIED'
          WHERE unit_id = ?
            AND NOT EXISTS (
              SELECT 1 FROM leases
               WHERE unit_id = ? AND lease_status = 'ACTIVE'
            )`,
        [l.unit_id, l.unit_id],
      );

      await notify(
        l.tenant_id,
        "LEASE",
        "Lease completed",
        `Your lease #${l.lease_id} has ended and is now marked completed.`,
        "leases",
        l.lease_id,
      );

      completed++;
    } catch (err) {
      console.error(`[expire-leases] lease ${l.lease_id} failed:`, err.message);
    }
  }

  console.log(`[expire-leases] completed=${completed} total=${expired.length}`);
  return { completed, total: expired.length };
}
