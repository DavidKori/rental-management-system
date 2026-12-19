// jobs/overdueRentReminders.job.js
import { query } from "../config/db.js";
import { notify } from "../services/notificationService.js";
import { sendMail } from "../services/emailService.js";
import { rentOverdue } from "../services/emailTemplates.js";

export async function sendOverdueReminders() {
  const today = new Date().toISOString().slice(0, 10);

  // Charges that are past due and still have a balance
  const charges = await query(
    `SELECT rc.charge_id, rc.lease_id, rc.amount, rc.due_date,
            l.tenant_id,
            u.full_name  AS tenant_name,
            u.email      AS tenant_email,
            un.unit_number,
            p.property_name,
            DATEDIFF(CURDATE(), rc.due_date) AS days_overdue,
            (rc.amount - COALESCE(SUM(pa.amount_allocated), 0)) AS balance
       FROM rent_charges rc
       JOIN leases l      ON l.lease_id = rc.lease_id
       JOIN users u       ON u.user_id = l.tenant_id
       JOIN units un      ON un.unit_id = l.unit_id
       JOIN properties p  ON p.property_id = un.property_id
       LEFT JOIN payment_allocations pa ON pa.charge_id = rc.charge_id
      WHERE rc.due_date < ?
        AND l.lease_status = 'ACTIVE'
      GROUP BY rc.charge_id
      HAVING balance > 0`,
    [today],
  );

  let sent = 0,
    deduped = 0,
    emailed = 0;

  for (const c of charges) {
    // Dedupe: skip if a reminder was already sent today for this charge
    const [existing] = await query(
      `SELECT notification_id FROM notifications
        WHERE user_id = ?
          AND reference_table = 'rent_charges'
          AND reference_id = ?
          AND DATE(created_at) = ?
          AND title = 'Rent overdue'
        LIMIT 1`,
      [c.tenant_id, c.charge_id, today],
    );

    if (existing) {
      deduped++;
      continue;
    }

    await notify(
      c.tenant_id,
      "PAYMENT",
      "Rent overdue",
      `Your rent charge #${c.charge_id} of KES ${Number(c.balance).toLocaleString()} was due on ${c.due_date} and remains unpaid.`,
      "rent_charges",
      c.charge_id,
    );

    if (c.tenant_email) {
      const tpl = rentOverdue({
        name: c.tenant_name,
        amount: c.balance,
        dueDate: c.due_date,
        daysOverdue: Number(c.days_overdue),
        propertyName: c.property_name,
        unitNumber: c.unit_number,
        chargeId: c.charge_id,
      });
      const result = await sendMail({ to: c.tenant_email, ...tpl });
      if (result?.ok) emailed++;
    }

    sent++;
  }

  console.log(
    `[overdue-reminders] sent=${sent} deduped=${deduped} emailed=${emailed} total=${charges.length}`,
  );
  return { sent, deduped, emailed, total: charges.length };
}
