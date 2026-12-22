// controllers/maintenanceController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";
import { notify } from "../services/notificationService.js";

const MAINT_SELECT = `
  mr.maintenance_id AS maintenanceId,
  mr.unit_id        AS unitId,
  mr.tenant_id      AS tenantId,
  mr.assigned_to    AS assignedTo,
  mr.title,
  mr.description,
  mr.priority,
  mr.status,
  mr.submitted_at   AS submittedAt,
  mr.completed_at   AS completedAt,
  tn.full_name      AS tenantName,
  tn.email          AS tenantEmail,
  tn.phone          AS tenantPhone,
  asg.full_name     AS assignedToName,
  un.unit_number    AS unitNumber,
  un.unit_name      AS unitName,
  pr.property_id    AS propertyId,
  pr.property_name  AS propertyName,
  pr.landlord_id    AS landlordId
`;

const MAINT_JOINS = `
  FROM maintenance_requests mr
  JOIN users tn       ON tn.user_id = mr.tenant_id
  JOIN users asg      ON asg.user_id = mr.assigned_to
  JOIN units un       ON un.unit_id = mr.unit_id
  JOIN properties pr  ON pr.property_id = un.property_id
`;

/* ================================================================ */
/* GET /api/v1/maintenance                                           */
/* Landlord: all requests on own properties (any status)             */
/* Tenant:   own requests                                           */
/* Filters: ?status= &priority= &unitId=                             */
/* ================================================================ */
export const listMaintenance = asyncHandler(async (req, res) => {
  const { status, priority, unitId } = req.query;

  const where = [];
  const params = [];

  if (req.user.role === "LANDLORD") {
    where.push("pr.landlord_id = ?");
    params.push(req.user.userId);
  } else if (req.user.role === "TENANT") {
    where.push("mr.tenant_id = ?");
    params.push(req.user.userId);
  } else {
    throw new AppError(403, "Forbidden");
  }

  if (status) {
    where.push("mr.status = ?");
    params.push(status);
  }
  if (priority) {
    where.push("mr.priority = ?");
    params.push(priority);
  }
  if (unitId) {
    where.push("mr.unit_id = ?");
    params.push(Number(unitId));
  }

  const [rows] = await query(
    `SELECT ${MAINT_SELECT} ${MAINT_JOINS}
      WHERE ${where.join(" AND ")}
      ORDER BY
        FIELD(mr.status, 'SUBMITTED','IN_PROGRESS','COMPLETED','REJECTED'),
        FIELD(mr.priority, 'HIGH','MEDIUM','LOW'),
        mr.submitted_at DESC`,
    params,
  );

  res.json({ data: rows });
});

/* ================================================================ */
/* GET /api/v1/maintenance/:id                                       */
/* ================================================================ */
export const getMaintenance = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid maintenance id");

  const [rows] = await query(
    `SELECT ${MAINT_SELECT} ${MAINT_JOINS} WHERE mr.maintenance_id = ?`,
    [id],
  );
  const row = rows[0];
  if (!row) throw new AppError(404, "Maintenance request not found");

  if (req.user.role === "LANDLORD" && row.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }
  if (req.user.role === "TENANT" && row.tenantId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  res.json({ data: row });
});

/* ================================================================ */
/* POST /api/v1/maintenance                  (TENANT only)          */
/* body: { title, description, priority?, unitId? }                 */
/* unitId defaults to tenant's active lease unit.                   */
/* ================================================================ */
export const createMaintenance = asyncHandler(async (req, res) => {
  if (req.user.role !== "TENANT")
    throw new AppError(403, "Only tenants can create maintenance requests");

  const { title, description, priority = "MEDIUM", unitId } = req.body;

  if (!title || typeof title !== "string" || title.trim().length < 3) {
    throw new AppError(400, "title is required (min 3 chars)");
  }
  if (
    !description ||
    typeof description !== "string" ||
    description.trim().length < 5
  ) {
    throw new AppError(400, "description is required (min 5 chars)");
  }
  if (!["LOW", "MEDIUM", "HIGH"].includes(priority)) {
    throw new AppError(400, "priority must be LOW, MEDIUM, or HIGH");
  }

  // Find the tenant's active lease
  const [leaseRows] = await query(
    `SELECT l.lease_id, l.unit_id, pr.landlord_id
       FROM leases l
       JOIN units un ON un.unit_id = l.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE l.tenant_id = ? AND l.lease_status = 'ACTIVE'
      LIMIT 1`,
    [req.user.userId],
  );
  const lease = leaseRows[0];
  if (!lease)
    throw new AppError(409, "You have no active lease — cannot file a request");

  const targetUnitId = unitId ? Number(unitId) : lease.unit_id;
  if (targetUnitId !== lease.unit_id) {
    throw new AppError(403, "You can only file against your active lease unit");
  }

  const [result] = await query(
    `INSERT INTO maintenance_requests
       (unit_id, tenant_id, assigned_to, title, description, priority, status)
     VALUES (?, ?, ?, ?, ?, ?, 'SUBMITTED')`,
    [
      targetUnitId,
      req.user.userId,
      lease.landlord_id,
      title.trim(),
      description.trim(),
      priority,
    ],
  );

  const maintenanceId = result.insertId;

  await log(
    req.user.userId,
    "CREATE_MAINTENANCE",
    "maintenance_requests",
    maintenanceId,
    JSON.stringify({ unitId: targetUnitId, priority }),
  );

  await notify(
    lease.landlord_id,
    "MAINTENANCE",
    "New maintenance request",
    `Tenant filed "${title}" (${priority}) on unit ${targetUnitId}.`,
    "maintenance_requests",
    maintenanceId,
  );

  res.status(201).json({
    data: {
      maintenanceId,
      unitId: targetUnitId,
      tenantId: req.user.userId,
      assignedTo: lease.landlord_id,
      title: title.trim(),
      description: description.trim(),
      priority,
      status: "SUBMITTED",
      submittedAt: new Date(),
    },
  });
});

/* ================================================================ */
/* PATCH /api/v1/maintenance/:id/assign      (LANDLORD only)        */
/* body: { assignedTo }                                             */
/* SUBMITTED → IN_PROGRESS                                          */
/* ================================================================ */
export const assignMaintenance = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid maintenance id");

  const { assignedTo } = req.body;
  if (!Number.isInteger(Number(assignedTo)) || Number(assignedTo) <= 0) {
    throw new AppError(400, "assignedTo is required");
  }

  const [maintRows] = await query(
    `SELECT mr.maintenance_id, mr.status, mr.tenant_id, mr.unit_id,
            pr.landlord_id
       FROM maintenance_requests mr
       JOIN units un ON un.unit_id = mr.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE mr.maintenance_id = ?`,
    [id],
  );
  const maint = maintRows[0];
  if (!maint) throw new AppError(404, "Maintenance request not found");
  if (maint.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");
  if (maint.status !== "SUBMITTED") {
    throw new AppError(409, `Cannot assign from status ${maint.status}`);
  }

  // Assignee must be a LANDLORD and not the same as tenant
  const [assigneeRows] = await query(
    `SELECT user_id, role FROM users WHERE user_id = ? AND deleted_at IS NULL`,
    [Number(assignedTo)],
  );
  const assignee = assigneeRows[0];
  if (!assignee) throw new AppError(404, "Assignee not found");
  if (assignee.role !== "LANDLORD")
    throw new AppError(400, "Assignee must be a landlord");

  await query(
    `UPDATE maintenance_requests
        SET assigned_to = ?, status = 'IN_PROGRESS'
      WHERE maintenance_id = ?`,
    [Number(assignedTo), id],
  );

  await log(
    req.user.userId,
    "ASSIGN_MAINTENANCE",
    "maintenance_requests",
    id,
    JSON.stringify({ assignedTo: Number(assignedTo) }),
  );

  if (Number(assignedTo) !== maint.tenant_id) {
    await notify(
      Number(assignedTo),
      "MAINTENANCE",
      "Maintenance assigned to you",
      `Request #${id} on unit ${maint.unit_id} is now yours.`,
      "maintenance_requests",
      id,
    );
  }
  await notify(
    maint.tenant_id,
    "MAINTENANCE",
    "Maintenance in progress",
    `Your request #${id} is being handled.`,
    "maintenance_requests",
    id,
  );

  res.json({
    data: {
      maintenanceId: id,
      assignedTo: Number(assignedTo),
      status: "IN_PROGRESS",
    },
  });
});

/* ================================================================ */
/* PATCH /api/v1/maintenance/:id/complete    (LANDLORD only)        */
/* body: { resolutionNotes? }                                       */
/* IN_PROGRESS → COMPLETED                                          */
/* ================================================================ */
export const completeMaintenance = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid maintenance id");

  const { resolutionNotes = null } = req.body || {};

  const [maintRows] = await query(
    `SELECT mr.maintenance_id, mr.status, mr.tenant_id, mr.unit_id,
            pr.landlord_id
       FROM maintenance_requests mr
       JOIN units un ON un.unit_id = mr.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE mr.maintenance_id = ?`,
    [id],
  );
  const maint = maintRows[0];
  if (!maint) throw new AppError(404, "Maintenance request not found");
  if (maint.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");
  if (maint.status !== "IN_PROGRESS") {
    throw new AppError(409, `Cannot complete from status ${maint.status}`);
  }

  await query(
    `UPDATE maintenance_requests
        SET status = 'COMPLETED',
            completed_at = NOW(),
            resolution_notes = ?
      WHERE maintenance_id = ?`,
    [resolutionNotes, id],
  );

  await log(
    req.user.userId,
    "COMPLETE_MAINTENANCE",
    "maintenance_requests",
    id,
    JSON.stringify({ resolutionNotes }),
  );

  await notify(
    maint.tenant_id,
    "MAINTENANCE",
    "Maintenance completed",
    `Your request #${id} has been marked as completed.`,
    "maintenance_requests",
    id,
  );

  res.json({
    data: { maintenanceId: id, status: "COMPLETED", completedAt: new Date() },
  });
});

/* ================================================================ */
/* PATCH /api/v1/maintenance/:id/reject      (LANDLORD only)        */
/* body: { reason? }                                                */
/* SUBMITTED | IN_PROGRESS → REJECTED                               */
/* ================================================================ */
export const rejectMaintenance = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid maintenance id");

  const { reason = null } = req.body || {};

  const [maintRows] = await query(
    `SELECT mr.maintenance_id, mr.status, mr.tenant_id,
            pr.landlord_id
       FROM maintenance_requests mr
       JOIN units un ON un.unit_id = mr.unit_id
       JOIN properties pr ON pr.property_id = un.property_id
      WHERE mr.maintenance_id = ?`,
    [id],
  );
  const maint = maintRows[0];
  if (!maint) throw new AppError(404, "Maintenance request not found");
  if (maint.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");
  if (!["SUBMITTED", "IN_PROGRESS"].includes(maint.status)) {
    throw new AppError(409, `Cannot reject from status ${maint.status}`);
  }

  await query(
    `UPDATE maintenance_requests
        SET status = 'REJECTED',
            completed_at = NOW(),
            resolution_notes = ?
      WHERE maintenance_id = ?`,
    [reason, id],
  );

  await log(
    req.user.userId,
    "REJECT_MAINTENANCE",
    "maintenance_requests",
    id,
    JSON.stringify({ reason }),
  );

  await notify(
    maint.tenant_id,
    "MAINTENANCE",
    "Maintenance rejected",
    `Your request #${id} was rejected.${reason ? " Reason: " + reason : ""}`,
    "maintenance_requests",
    id,
  );

  res.json({ data: { maintenanceId: id, status: "REJECTED" } });
});
