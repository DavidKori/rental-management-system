// controllers/dashboardController.js
import { query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";

/* ================================================================ */
/* GET /api/v1/dashboard                                             */
/* Single entry point. Branches on req.user.role.                    */
/* ================================================================ */
export const getDashboard = asyncHandler(async (req, res) => {
  if (req.user.role === "LANDLORD") {
    return res.json({
      role: "LANDLORD",
      data: await landlordDashboard(req.user.userId),
    });
  }
  if (req.user.role === "TENANT") {
    return res.json({
      role: "TENANT",
      data: await tenantDashboard(req.user.userId),
    });
  }
  throw new AppError(403, "Unsupported role");
});

/* ================================================================ */
/* LANDLORD                                                          */
/* ================================================================ */
async function landlordDashboard(landlordId) {
  // 1. Unit counts by status — scoped to this landlord's properties
  const [unitRows] = await query(
    `SELECT u.status, COUNT(*) AS c
       FROM units u
       JOIN properties p ON p.property_id = u.property_id
      WHERE p.landlord_id = ?
      GROUP BY u.status`,
    [landlordId],
  );
  const units = { OCCUPIED: 0, UNOCCUPIED: 0, UNDER_MAINTENANCE: 0, total: 0 };
  for (const r of unitRows) {
    units[r.status] = Number(r.c);
    units.total += Number(r.c);
  }

  // 2. Rent collected this month + outstanding across all active leases
  const [[money]] = await query(
    `SELECT
       COALESCE(SUM(p.amount), 0)                                    AS collectedThisMonth,
       (SELECT COALESCE(SUM(rc.amount), 0)
          FROM rent_charges rc
          JOIN leases l ON l.lease_id = rc.lease_id
          JOIN units u  ON u.unit_id  = l.unit_id
          JOIN properties pr ON pr.property_id = u.property_id
         WHERE pr.landlord_id = ?
           AND l.lease_status = 'ACTIVE')                            AS totalChargedActive,
       (SELECT COALESCE(SUM(pa.amount_allocated), 0)
          FROM payment_allocations pa
          JOIN payments pay ON pay.payment_id = pa.payment_id
          JOIN leases l ON l.lease_id = pay.lease_id
          JOIN units u  ON u.unit_id  = l.unit_id
          JOIN properties pr ON pr.property_id = u.property_id
         WHERE pr.landlord_id = ?
           AND l.lease_status = 'ACTIVE')                            AS totalPaidActive
       FROM payments p
       JOIN leases l ON l.lease_id = p.lease_id
       JOIN units u  ON u.unit_id  = l.unit_id
       JOIN properties pr ON pr.property_id = u.property_id
      WHERE pr.landlord_id = ?
        AND p.status = 'CONFIRMED'
        AND DATE_FORMAT(p.payment_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')`,
    [landlordId, landlordId, landlordId],
  );
  const outstanding = Math.max(
    0,
    Number(money.totalChargedActive) - Number(money.totalPaidActive),
  );

  // 3. People
  const [[people]] = await query(
    `SELECT
       (SELECT COUNT(DISTINCT l.tenant_id)
          FROM leases l
          JOIN units u ON u.unit_id = l.unit_id
          JOIN properties pr ON pr.property_id = u.property_id
         WHERE pr.landlord_id = ? AND l.lease_status = 'ACTIVE') AS activeTenants,
       (SELECT COUNT(*)
          FROM tenancy_requests tr
          JOIN units u ON u.unit_id = tr.unit_id
          JOIN properties pr ON pr.property_id = u.property_id
         WHERE pr.landlord_id = ? AND tr.request_status = 'PENDING') AS pendingRequests`,
    [landlordId, landlordId],
  );

  // 4. Maintenance summary
  const [maintRows] = await query(
    `SELECT mr.status, COUNT(*) AS c
       FROM maintenance_requests mr
       JOIN units u ON u.unit_id = mr.unit_id
       JOIN properties pr ON pr.property_id = u.property_id
      WHERE pr.landlord_id = ?
      GROUP BY mr.status`,
    [landlordId],
  );
  const maintenance = {
    SUBMITTED: 0,
    IN_PROGRESS: 0,
    COMPLETED: 0,
    REJECTED: 0,
    open: 0,
  };
  for (const r of maintRows) {
    maintenance[r.status] = Number(r.c);
    if (r.status === "SUBMITTED" || r.status === "IN_PROGRESS") {
      maintenance.open += Number(r.c);
    }
  }

  // 5. Deposits held vs required (active leases only)
  const [[deposits]] = await query(
    `SELECT
       COALESCE(SUM(sd.required_amount), 0) AS required,
       COALESCE(SUM(recv.received), 0)      AS received
       FROM security_deposits sd
       JOIN leases l ON l.lease_id = sd.lease_id
       JOIN units u  ON u.unit_id  = l.unit_id
       JOIN properties pr ON pr.property_id = u.property_id
       LEFT JOIN (
         SELECT deposit_id, SUM(amount) AS received
           FROM deposit_transactions
          WHERE transaction_type IN ('RECEIVED','ADJUSTMENT')
          GROUP BY deposit_id
       ) recv ON recv.deposit_id = sd.deposit_id
      WHERE pr.landlord_id = ? AND l.lease_status = 'ACTIVE'`,
    [landlordId],
  );
  const depositShortfall = Math.max(
    0,
    Number(deposits.required) - Number(deposits.received),
  );

  // 6. Recent activity (last 5 payments, last 5 tenancy requests)
  const [recentPayments] = await query(
    `SELECT p.payment_id AS paymentId, p.amount, p.payment_method AS method,
            p.payment_date AS paidAt, u.full_name AS tenantName,
            un.unit_number AS unitNumber
       FROM payments p
       JOIN leases l ON l.lease_id = p.lease_id
       JOIN users u  ON u.user_id  = l.tenant_id
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE pr.landlord_id = ? AND p.status = 'CONFIRMED'
      ORDER BY p.payment_date DESC LIMIT 5`,
    [landlordId],
  );

  const [recentRequests] = await query(
    `SELECT tr.request_id AS requestId, tr.requested_start_date AS requestedStart,
            tr.request_status AS status, tr.created_at AS createdAt,
            u.full_name AS tenantName, un.unit_number AS unitNumber
       FROM tenancy_requests tr
       JOIN users u  ON u.user_id  = tr.tenant_id
       JOIN units un ON un.unit_id = tr.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE pr.landlord_id = ?
      ORDER BY tr.created_at DESC LIMIT 5`,
    [landlordId],
  );

  return {
    units,
    occupancyRate: units.total
      ? Math.round((units.OCCUPIED / units.total) * 100)
      : 0,
    money: {
      collectedThisMonth: Number(money.collectedThisMonth),
      outstanding,
    },
    people: {
      activeTenants: Number(people.activeTenants),
      pendingRequests: Number(people.pendingRequests),
    },
    maintenance,
    deposits: {
      required: Number(deposits.required),
      received: Number(deposits.received),
      shortfall: depositShortfall,
    },
    recent: { payments: recentPayments, tenancyRequests: recentRequests },
  };
}

/* ================================================================ */
/* TENANT                                                            */
/* ================================================================ */
async function tenantDashboard(tenantId) {
  // 1. Active lease + unit + property (null if no lease)
  const [[lease]] = await query(
    `SELECT l.lease_id AS leaseId, l.start_date AS startDate, l.end_date AS endDate,
            l.monthly_rent AS monthlyRent, l.lease_status AS leaseStatus,
            un.unit_id AS unitId, un.unit_number AS unitNumber,
            un.unit_name AS unitName, un.status AS unitStatus,
            pr.property_id AS propertyId, pr.property_name AS propertyName,
            landlord.user_id AS landlordId, landlord.full_name AS landlordName,
            landlord.phone AS landlordPhone, landlord.email AS landlordEmail
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
       JOIN users landlord ON landlord.user_id = pr.landlord_id
      WHERE l.tenant_id = ? AND l.lease_status = 'ACTIVE'
      LIMIT 1`,
    [tenantId],
  );

  if (!lease) {
    return {
      lease: null,
      message: "You have no active lease.",
      payments: { paidThisMonth: 0, lastPayment: null },
      balance: { outstanding: 0, charges: [] },
      deposit: null,
      maintenance: { open: 0, items: [] },
      notifications: { unread: 0, recent: [] },
    };
  }

  // 2. Paid this month + last payment
  const [[paid]] = await query(
    `SELECT COALESCE(SUM(p.amount), 0) AS paidThisMonth
       FROM payments p
      WHERE p.lease_id = ? AND p.status = 'CONFIRMED'
        AND DATE_FORMAT(p.payment_date, '%Y-%m') = DATE_FORMAT(CURDATE(), '%Y-%m')`,
    [lease.leaseId],
  );

  const [[lastPayment]] = await query(
    `SELECT payment_id AS paymentId, amount, payment_method AS method,
            transaction_reference AS reference, payment_date AS paidAt
       FROM payments
      WHERE lease_id = ? AND status = 'CONFIRMED'
      ORDER BY payment_date DESC LIMIT 1`,
    [lease.leaseId],
  );

  // 3. Outstanding charges (unpaid / partially paid), oldest first
  const [charges] = await query(
    `SELECT rc.charge_id AS chargeId, rc.period_start AS periodStart,
            rc.period_end AS periodEnd, rc.due_date AS dueDate,
            rc.amount AS amount,
            COALESCE(SUM(pa.amount_allocated), 0) AS allocated,
            (rc.amount - COALESCE(SUM(pa.amount_allocated), 0)) AS balance
       FROM rent_charges rc
       LEFT JOIN payment_allocations pa ON pa.charge_id = rc.charge_id
      WHERE rc.lease_id = ?
      GROUP BY rc.charge_id
      HAVING balance > 0
      ORDER BY rc.due_date ASC
      LIMIT 6`,
    [lease.leaseId],
  );
  const outstanding = charges.reduce((s, c) => s + Number(c.balance), 0);

  // 4. Deposit status
  const [[deposit]] = await query(
    `SELECT sd.deposit_id AS depositId, sd.required_amount AS required,
            COALESCE(SUM(dt.amount), 0) AS received
       FROM security_deposits sd
       LEFT JOIN deposit_transactions dt
         ON dt.deposit_id = sd.deposit_id
        AND dt.transaction_type IN ('RECEIVED','ADJUSTMENT')
      WHERE sd.lease_id = ?
      GROUP BY sd.deposit_id`,
    [lease.leaseId],
  );

  // 5. My open maintenance
  const [[maintOpen]] = await query(
    `SELECT COUNT(*) AS open
       FROM maintenance_requests
      WHERE tenant_id = ? AND status IN ('SUBMITTED','IN_PROGRESS')`,
    [tenantId],
  );

  const [maintenanceItems] = await query(
    `SELECT maintenance_id AS maintenanceId, title, priority, status, submitted_at AS submittedAt
       FROM maintenance_requests
      WHERE tenant_id = ?
      ORDER BY submitted_at DESC LIMIT 3`,
    [tenantId],
  );

  // 6. Recent notifications
  const [[unread]] = await query(
    `SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0`,
    [tenantId],
  );

  const [recentNotifs] = await query(
    `SELECT notification_id AS notificationId, type, title, message,
            is_read AS isRead, created_at AS createdAt
       FROM notifications
      WHERE user_id = ?
      ORDER BY created_at DESC LIMIT 5`,
    [tenantId],
  );

  return {
    lease,
    payments: {
      paidThisMonth: Number(paid.paidThisMonth),
      lastPayment: lastPayment || null,
    },
    balance: {
      outstanding,
      currency: "KES",
      charges,
    },
    deposit: deposit
      ? {
          required: Number(deposit.required),
          received: Number(deposit.received),
          shortfall: Math.max(
            0,
            Number(deposit.required) - Number(deposit.received),
          ),
        }
      : null,
    maintenance: {
      open: Number(maintOpen.open),
      items: maintenanceItems,
    },
    notifications: {
      unread: Number(unread.unread),
      recent: recentNotifs,
    },
  };
}
