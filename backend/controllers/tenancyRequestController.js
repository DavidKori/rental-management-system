// controllers/tenancyRequestController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";

const REQUEST_SELECT = `
  tr.request_id             AS requestId,
  tr.tenant_id              AS tenantId,
  tr.unit_id                AS unitId,
  tr.requested_start_date   AS requestedStartDate,
  tr.request_status         AS requestStatus,
  tr.reviewed_by            AS reviewedBy,
  tr.reviewed_at            AS reviewedAt,
  tr.rejection_reason       AS rejectionReason,
  tr.created_at             AS createdAt,
  t.full_name               AS tenantName,
  t.email                   AS tenantEmail,
  t.phone                   AS tenantPhone,
  u.unit_number             AS unitNumber,
  u.unit_name               AS unitName,
  u.unit_type               AS unitType,
  u.monthly_rent            AS monthlyRent,
  u.status                  AS unitStatus,
  p.property_id             AS propertyId,
  p.property_name           AS propertyName,
  p.landlord_id             AS landlordId,
  rv.full_name              AS reviewedByName
`;

const REQUEST_JOINS = `
  FROM tenancy_requests tr
  JOIN users t       ON t.user_id = tr.tenant_id
  JOIN units u       ON u.unit_id = tr.unit_id
  JOIN properties p  ON p.property_id = u.property_id
  LEFT JOIN users rv ON rv.user_id = tr.reviewed_by
`;

/* ================================================================ */
/* GET /api/v1/tenancy-requests                                      */
/* Tenant: own requests                                              */
/* Landlord: requests on own units                                   */
/* Filters: ?status= &unitId= &tenantId=                             */
/* ================================================================ */
export const listRequests = asyncHandler(async (req, res) => {
  const { status, unitId, tenantId } = req.query;

  const where = [];
  const params = [];

  if (req.user.role === "LANDLORD") {
    where.push("p.landlord_id = ?");
    params.push(req.user.userId);
  } else if (req.user.role === "TENANT") {
    where.push("tr.tenant_id = ?");
    params.push(req.user.userId);
  } else {
    throw new AppError(403, "Forbidden");
  }

  if (status) {
    if (!["PENDING", "APPROVED", "REJECTED"].includes(status)) {
      throw new AppError(400, "Invalid status filter");
    }
    where.push("tr.request_status = ?");
    params.push(status);
  }
  if (unitId) {
    where.push("tr.unit_id = ?");
    params.push(Number(unitId));
  }
  if (tenantId && req.user.role === "LANDLORD") {
    where.push("tr.tenant_id = ?");
    params.push(Number(tenantId));
  }

  const [rows] = await query(
    `SELECT ${REQUEST_SELECT} ${REQUEST_JOINS}
      WHERE ${where.join(" AND ")}
      ORDER BY
        FIELD(tr.request_status, 'PENDING','APPROVED','REJECTED'),
        tr.created_at DESC`,
    params,
  );

  res.json({
    data: rows.map((r) => ({ ...r, monthlyRent: Number(r.monthlyRent) })),
  });
});

/* ================================================================ */
/* GET /api/v1/tenancy-requests/:id                                  */
/* ================================================================ */
export const getRequest = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid request id");

  const [row] = await query(
    `SELECT ${REQUEST_SELECT} ${REQUEST_JOINS} WHERE tr.request_id = ?`,
    [id],
  );
  if (!row) throw new AppError(404, "Tenancy request not found");

  if (req.user.role === "LANDLORD" && row.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && row.tenantId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  // Attach the created lease id if approved
  let lease = null;
  if (row.requestStatus === "APPROVED") {
    const [l] = await query(
      `SELECT lease_id AS leaseId, start_date AS startDate,
              end_date AS endDate, lease_status AS leaseStatus
         FROM leases WHERE tenancy_request_id = ? LIMIT 1`,
      [id],
    );
    lease = l || null;
  }

  res.json({
    data: { ...row, monthlyRent: Number(row.monthlyRent), lease },
  });
});

/* ================================================================ */
/* POST /api/v1/tenancy-requests          (TENANT only)             */
/* body: { unitId, requestedStartDate }                             */
/* ================================================================ */
export const createRequest = asyncHandler(async (req, res) => {
  const { unitId, requestedStartDate } = req.body;

  if (!Number.isInteger(Number(unitId)) || Number(unitId) <= 0) {
    throw new AppError(400, "unitId is required");
  }
  if (!requestedStartDate || !/^\d{4}-\d{2}-\d{2}$/.test(requestedStartDate)) {
    throw new AppError(400, "requestedStartDate must be YYYY-MM-DD");
  }

  const today = new Date().toISOString().slice(0, 10);
  if (requestedStartDate < today) {
    throw new AppError(
      400,
      "requestedStartDate must be today or in the future",
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock the unit — prevents races with concurrent requests / lease creation
    const [unitRows] = await conn.execute(
      `SELECT u.unit_id, u.status, u.monthly_rent, p.landlord_id,
              (SELECT COUNT(*) FROM leases l
                WHERE l.unit_id = u.unit_id
                  AND l.lease_status IN ('PENDING','ACTIVE')) AS blockingLeases
         FROM units u
         JOIN properties p ON p.property_id = u.property_id
        WHERE u.unit_id = ?
        FOR UPDATE`,
      [Number(unitId)],
    );
    if (!unitRows.length) throw new AppError(404, "Unit not found");
    const unit = unitRows[0];

    if (unit.status !== "UNOCCUPIED" || Number(unit.blockingLeases) > 0) {
      throw new AppError(409, "Unit is not available", "UNIT_NOT_AVAILABLE");
    }

    // Tenant cannot already have a pending request for the same unit
    const [dup] = await conn.execute(
      `SELECT request_id FROM tenancy_requests
        WHERE tenant_id = ? AND unit_id = ? AND request_status = 'PENDING'`,
      [req.user.userId, Number(unitId)],
    );
    if (dup.length) {
      throw new AppError(
        409,
        "You already have a pending request for this unit",
        "DUPLICATE_REQUEST",
      );
    }

    const [insRes] = await conn.execute(
      `INSERT INTO tenancy_requests
         (tenant_id, unit_id, requested_start_date, request_status)
       VALUES (?, ?, ?, 'PENDING')`,
      [req.user.userId, Number(unitId), requestedStartDate],
    );

    await conn.commit();

    const requestId = insRes.insertId;

    await log(
      req.user.userId,
      "CREATE_TENANCY_REQUEST",
      "tenancy_requests",
      requestId,
      JSON.stringify({ unitId: Number(unitId), requestedStartDate }),
    );

    // Notify landlord
    const [tenantRow] = await query(
      `SELECT full_name FROM users WHERE user_id = ?`,
      [req.user.userId],
    );
    await notify(
      unit.landlord_id,
      "TENANCY_REQUEST",
      "New tenancy request",
      `${tenantRow.full_name} requested unit ${unitId} starting ${requestedStartDate}.`,
      "tenancy_requests",
      requestId,
    );

    res.status(201).json({
      data: {
        requestId,
        tenantId: req.user.userId,
        unitId: Number(unitId),
        requestedStartDate,
        requestStatus: "PENDING",
        createdAt: new Date(),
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
/* PATCH /api/v1/tenancy-requests/:id/approve  (LANDLORD only)      */
/* Creates lease + deposit + first rent charge in one transaction.  */
/* body: { endDate, securityDepositAmount? }                        */
/* endDate required — landlord sets the lease term explicitly.      */
/* ================================================================ */
export const approveRequest = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid request id");

  const { endDate, securityDepositAmount } = req.body;

  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new AppError(400, "endDate is required (YYYY-MM-DD)");
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Lock the request
    const [reqRows] = await conn.execute(
      `SELECT tr.request_id, tr.tenant_id, tr.unit_id, tr.requested_start_date,
              tr.request_status, p.landlord_id
         FROM tenancy_requests tr
         JOIN units u      ON u.unit_id = tr.unit_id
         JOIN properties p ON p.property_id = u.property_id
        WHERE tr.request_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!reqRows.length) throw new AppError(404, "Tenancy request not found");
    const tr = reqRows[0];

    if (tr.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (tr.request_status !== "PENDING") {
      throw new AppError(409, `Request is already ${tr.request_status}`);
    }

    // Lock the unit and re-check availability
    const [unitRows] = await conn.execute(
      `SELECT u.unit_id, u.status, u.monthly_rent,
              (SELECT COUNT(*) FROM leases l
                WHERE l.unit_id = u.unit_id
                  AND l.lease_status IN ('PENDING','ACTIVE')) AS blockingLeases
         FROM units u
        WHERE u.unit_id = ?
        FOR UPDATE`,
      [tr.unit_id],
    );
    if (!unitRows.length) throw new AppError(404, "Unit not found");
    const unit = unitRows[0];
    if (unit.status !== "UNOCCUPIED" || Number(unit.blockingLeases) > 0) {
      throw new AppError(
        409,
        "Unit is no longer available",
        "UNIT_NOT_AVAILABLE",
      );
    }

    // Validate endDate
    if (endDate < tr.requested_start_date) {
      throw new AppError(
        400,
        "endDate must be on or after requested start date",
      );
    }

    // Compute deposit — default to one month's rent
    const depositAmount =
      typeof securityDepositAmount === "number"
        ? securityDepositAmount
        : Number(unit.monthly_rent);

    if (depositAmount < 0) {
      throw new AppError(400, "securityDepositAmount must be non-negative");
    }

    // ---- 1. Create lease (ACTIVE) ----
    const [leaseRes] = await conn.execute(
      `INSERT INTO leases
         (unit_id, tenant_id, tenancy_request_id, start_date, end_date,
          monthly_rent, security_deposit_amount, lease_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')`,
      [
        tr.unit_id,
        tr.tenant_id,
        id,
        tr.requested_start_date,
        endDate,
        Number(unit.monthly_rent),
        depositAmount,
      ],
    );
    const leaseId = leaseRes.insertId;

    // ---- 2. Flip unit to OCCUPIED ----
    await conn.execute(
      `UPDATE units SET status = 'OCCUPIED' WHERE unit_id = ?`,
      [tr.unit_id],
    );

    // ---- 3. Create deposit (if positive) ----
    let depositId = null;
    if (depositAmount > 0) {
      const [dRes] = await conn.execute(
        `INSERT INTO security_deposits (lease_id, required_amount) VALUES (?, ?)`,
        [leaseId, depositAmount],
      );
      depositId = dRes.insertId;
    }

    // ---- 4. Create first rent charge (first month) ----
    const start = new Date(tr.requested_start_date);
    const endOfFirstMonth = new Date(start);
    endOfFirstMonth.setMonth(endOfFirstMonth.getMonth() + 1);
    endOfFirstMonth.setDate(endOfFirstMonth.getDate() - 1);
    const periodEnd =
      endOfFirstMonth > new Date(endDate)
        ? endDate
        : endOfFirstMonth.toISOString().slice(0, 10);

    const dueDate = new Date(start);
    dueDate.setDate(dueDate.getDate() + 4); // 5-day grace from start

    const [cRes] = await conn.execute(
      `INSERT INTO rent_charges
         (lease_id, period_start, period_end, due_date, amount, description)
       VALUES (?, ?, ?, ?, ?, 'First month rent')`,
      [
        leaseId,
        tr.requested_start_date,
        periodEnd,
        dueDate.toISOString().slice(0, 10),
        Number(unit.monthly_rent),
      ],
    );
    const firstChargeId = cRes.insertId;

    // ---- 5. Mark request APPROVED ----
    await conn.execute(
      `UPDATE tenancy_requests
          SET request_status = 'APPROVED',
              reviewed_by = ?,
              reviewed_at = NOW()
        WHERE request_id = ?`,
      [req.user.userId, id],
    );

    await conn.commit();

    // ---- Side effects (post-commit) ----
    await log(
      req.user.userId,
      "APPROVE_TENANCY_REQUEST",
      "tenancy_requests",
      id,
      JSON.stringify({ leaseId, depositId, firstChargeId, endDate }),
    );

    await notify(
      tr.tenant_id,
      "TENANCY_REQUEST",
      "Tenancy request approved",
      `Your request for unit ${tr.unit_id} was approved. Lease #${leaseId} starts ${tr.requested_start_date}.`,
      "tenancy_requests",
      id,
    );

    res.json({
      data: {
        requestId: id,
        requestStatus: "APPROVED",
        leaseId,
        depositId,
        firstChargeId,
        startDate: tr.requested_start_date,
        endDate,
        monthlyRent: Number(unit.monthly_rent),
        securityDepositAmount: depositAmount,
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
/* PATCH /api/v1/tenancy-requests/:id/reject    (LANDLORD only)     */
/* body: { reason? }                                                 */
/* ================================================================ */
export const rejectRequest = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid request id");

  const { reason = null } = req.body || {};

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [reqRows] = await conn.execute(
      `SELECT tr.request_id, tr.tenant_id, tr.unit_id, tr.request_status,
              p.landlord_id
         FROM tenancy_requests tr
         JOIN units u      ON u.unit_id = tr.unit_id
         JOIN properties p ON p.property_id = u.property_id
        WHERE tr.request_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!reqRows.length) throw new AppError(404, "Tenancy request not found");
    const tr = reqRows[0];

    if (tr.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");
    if (tr.request_status !== "PENDING") {
      throw new AppError(409, `Request is already ${tr.request_status}`);
    }

    await conn.execute(
      `UPDATE tenancy_requests
          SET request_status = 'REJECTED',
              reviewed_by = ?,
              reviewed_at = NOW(),
              rejection_reason = ?
        WHERE request_id = ?`,
      [req.user.userId, reason, id],
    );

    await conn.commit();

    await log(
      req.user.userId,
      "REJECT_TENANCY_REQUEST",
      "tenancy_requests",
      id,
      JSON.stringify({ reason }),
    );

    await notify(
      tr.tenant_id,
      "TENANCY_REQUEST",
      "Tenancy request rejected",
      `Your request for unit ${tr.unit_id} was rejected.${reason ? " Reason: " + reason : ""}`,
      "tenancy_requests",
      id,
    );

    res.json({
      data: {
        requestId: id,
        requestStatus: "REJECTED",
        rejectionReason: reason,
      },
    });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});
