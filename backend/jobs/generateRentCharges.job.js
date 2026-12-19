// jobs/generateRentCharges.job.js
import { query } from "../config/db.js";
import { notify } from "../services/notificationService.js";
import { sendMail } from "../services/emailService.js";
import { rentDue } from "../services/emailTemplates.js";

/**
 * Generate rent charges for the next calendar month for all ACTIVE leases.
 * Idempotent — the UNIQUE(lease_id, period_start, period_end) key prevents dupes.
 * Sends in-app notification + email to each tenant after creating the charge.
 */
export async function generateRentCharges() {
  const now = new Date();
  const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const dueDate = new Date(now.getFullYear(), now.getMonth(), 5);

  const fmt = (d) => d.toISOString().slice(0, 10);
  const ps = fmt(periodStart);
  const pe = fmt(periodEnd);
  const dd = fmt(dueDate);

  // Pull tenant + unit + property context so we can email
  const leases = await query(
    `SELECT l.lease_id, l.tenant_id, l.monthly_rent,
            u.full_name AS tenant_name, u.email AS tenant_email,
            un.unit_number,
            p.property_name
       FROM leases l
       JOIN users u       ON u.user_id = l.tenant_id
       JOIN units un      ON un.unit_id = l.unit_id
       JOIN properties p  ON p.property_id = un.property_id
      WHERE l.lease_status = 'ACTIVE'
        AND l.start_date <= ?
        AND l.end_date   >= ?`,
    [pe, ps],
  );

  let created = 0,
    skipped = 0,
    emailed = 0;

  for (const l of leases) {
    try {
      const [insRes] = await query(
        `INSERT INTO rent_charges
           (lease_id, period_start, period_end, due_date, amount, description)
         VALUES (?, ?, ?, ?, ?, 'Monthly rent')`,
        [l.lease_id, ps, pe, dd, l.monthly_rent],
      );
      created++;

      await notify(
        l.tenant_id,
        "PAYMENT",
        "Rent due",
        `Rent of KES ${Number(l.monthly_rent).toLocaleString()} for ${ps} to ${pe} is due on ${dd}.`,
        "rent_charges",
        insRes.insertId,
      );

      if (l.tenant_email) {
        const tpl = rentDue({
          name: l.tenant_name,
          amount: l.monthly_rent,
          periodStart: ps,
          periodEnd: pe,
          dueDate: dd,
          description: "Monthly rent",
          propertyName: l.property_name,
          unitNumber: l.unit_number,
        });
        const result = await sendMail({ to: l.tenant_email, ...tpl });
        if (result?.ok) emailed++;
      }
    } catch (err) {
      if (err.code === "ER_DUP_ENTRY") {
        skipped++; // already billed — safe to ignore
      } else {
        console.error(
          `[rent-charges] lease ${l.lease_id} failed:`,
          err.message,
        );
      }
    }
  }

  console.log(
    `[rent-charges] created=${created} skipped=${skipped} emailed=${emailed} total=${leases.length}`,
  );
  return { created, skipped, emailed, total: leases.length };
}
