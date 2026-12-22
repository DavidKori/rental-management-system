// controllers/unitController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";

const UNIT_SELECT = `
  u.unit_id       AS unitId,
  u.property_id   AS propertyId,
  u.unit_number   AS unitNumber,
  u.unit_name     AS unitName,
  u.unit_type     AS unitType,
  u.monthly_rent  AS monthlyRent,
  u.description,
  u.status,
  u.created_at    AS createdAt,
  p.property_name AS propertyName,
  p.landlord_id   AS landlordId,
  (SELECT COUNT(*) FROM leases l
    WHERE l.unit_id = u.unit_id AND l.lease_status = 'ACTIVE') AS activeLeaseCount
`;

const UNIT_JOINS = `
  FROM units u
  JOIN properties p ON p.property_id = u.property_id
`;

/* ================================================================ */
/* GET /api/v1/units                                                 */
/* Landlord: units on own properties                                 */
/* Filters: ?propertyId= &status= &type= &search= &page= &limit=     */
/* ================================================================ */
export const listUnits = asyncHandler(async (req, res) => {
  if (req.user.role !== "LANDLORD") {
    throw new AppError(403, "Only landlords can list units");
  }

  const { propertyId, status, type, search } = req.query;
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const limit = Math.min(
    100,
    Math.max(1, parseInt(req.query.limit || "20", 10)),
  );
  const offset = (page - 1) * limit;

  const where = ["p.landlord_id = ?"];
  const params = [req.user.userId];

  if (propertyId) {
    where.push("u.property_id = ?");
    params.push(Number(propertyId));
  }
  if (status) {
    if (!["OCCUPIED", "UNOCCUPIED", "UNDER_MAINTENANCE"].includes(status)) {
      throw new AppError(400, "Invalid status filter");
    }
    where.push("u.status = ?");
    params.push(status);
  }
  if (type) {
    where.push("u.unit_type = ?");
    params.push(type);
  }
  if (search) {
    where.push("(u.unit_number LIKE ? OR u.unit_name LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await query(
    `SELECT ${UNIT_SELECT} ${UNIT_JOINS} ${whereSql}
      ORDER BY u.property_id ASC, u.unit_number ASC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total ${UNIT_JOINS} ${whereSql}`,
    params,
  );

  res.json({
    data: rows.map((u) => ({
      ...u,
      monthlyRent: Number(u.monthlyRent),
      activeLeaseCount: Number(u.activeLeaseCount),
      isOccupied: Number(u.activeLeaseCount) > 0,
    })),
    meta: {
      page,
      limit,
      total: Number(total),
      pages: Math.ceil(Number(total) / limit),
    },
  });
});

/* ================================================================ */
/* GET /api/v1/units/available                                       */
/* Public-ish discovery endpoint: unoccupied units with no active    */
/* lease. Landlord sees own; tenant sees all (to browse).            */
/* Filters: ?propertyId= &minRent= &maxRent=                         */
/* ================================================================ */
export const listAvailableUnits = asyncHandler(async (req, res) => {
  const { propertyId, minRent, maxRent } = req.query;

  const where = [
    "u.status = 'UNOCCUPIED'",
    `NOT EXISTS (SELECT 1 FROM leases l
                  WHERE l.unit_id = u.unit_id AND l.lease_status IN ('PENDING','ACTIVE'))`,
  ];
  const params = [];

  if (req.user.role === "LANDLORD") {
    where.push("p.landlord_id = ?");
    params.push(req.user.userId);
  } else if (req.user.role === "TENANT") {
    where.push(
      "p.landlord_id = (SELECT landlord_id FROM users WHERE user_id = ?)",
    );
    params.push(req.user.userId);
  }
  // Tenants see all available units across landlords

  if (propertyId) {
    where.push("u.property_id = ?");
    params.push(Number(propertyId));
  }
  if (minRent) {
    where.push("u.monthly_rent >= ?");
    params.push(Number(minRent));
  }
  if (maxRent) {
    where.push("u.monthly_rent <= ?");
    params.push(Number(maxRent));
  }

  const [rows] = await query(
    `SELECT u.unit_id      AS unitId,
            u.property_id  AS propertyId,
            u.unit_number  AS unitNumber,
            u.unit_name    AS unitName,
            u.unit_type    AS unitType,
            u.monthly_rent AS monthlyRent,
            u.description,
            u.status,
            p.property_name AS propertyName,
            p.landlord_id   AS landlordId
       FROM units u
       JOIN properties p ON p.property_id = u.property_id
      WHERE ${where.join(" AND ")}
      ORDER BY u.monthly_rent ASC`,
    params,
  );

  res.json({
    data: rows.map((u) => ({ ...u, monthlyRent: Number(u.monthlyRent) })),
  });
});

/* ================================================================ */
/* GET /api/v1/units/:id                                             */
/* Full detail: unit + active lease + recent lease history          */
/* ================================================================ */
export const getUnit = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid unit id");

  const [unit] = await query(
    `SELECT ${UNIT_SELECT} ${UNIT_JOINS} WHERE u.unit_id = ?`,
    [id],
  );
  if (!unit) throw new AppError(404, "Unit not found");

  // Access: landlord must own; tenants can see any unit detail (for browsing)
  if (req.user.role === "LANDLORD" && unit.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  // Active lease (if any)
  const [activeLease] = await query(
    `SELECT l.lease_id     AS leaseId,
            l.start_date   AS startDate,
            l.end_date     AS endDate,
            l.monthly_rent AS monthlyRent,
            l.lease_status AS leaseStatus,
            t.user_id      AS tenantId,
            t.full_name    AS tenantName,
            t.email        AS tenantEmail,
            t.phone        AS tenantPhone
       FROM leases l
       JOIN users t ON t.user_id = l.tenant_id
      WHERE l.unit_id = ? AND l.lease_status = 'ACTIVE'
      LIMIT 1`,
    [id],
  );

  // Recent lease history (last 5)
  const leaseHistory = await query(
    `SELECT l.lease_id     AS leaseId,
            l.start_date   AS startDate,
            l.end_date     AS endDate,
            l.monthly_rent AS monthlyRent,
            l.lease_status AS leaseStatus,
            t.full_name    AS tenantName
       FROM leases l
       JOIN users t ON t.user_id = l.tenant_id
      WHERE l.unit_id = ?
      ORDER BY l.created_at DESC
      LIMIT 5`,
    [id],
  );

  res.json({
    data: {
      ...unit,
      monthlyRent: Number(unit.monthlyRent),
      activeLeaseCount: Number(unit.activeLeaseCount),
      isOccupied: Number(unit.activeLeaseCount) > 0,
      activeLease: activeLease || null,
      leaseHistory,
    },
  });
});

/* ================================================================ */
/* POST /api/v1/units                     (LANDLORD only)           */
/* body: { propertyId, unitNumber, unitName?, unitType?,            */
/*         monthlyRent, description? }                              */
/* ================================================================ */
export const createUnit = asyncHandler(async (req, res) => {
  const {
    propertyId,
    unitNumber,
    unitName = null,
    unitType = null,
    monthlyRent,
    description = null,
  } = req.body;

  if (!Number.isInteger(Number(propertyId)) || Number(propertyId) <= 0) {
    throw new AppError(400, "propertyId is required");
  }
  if (
    !unitNumber ||
    typeof unitNumber !== "string" ||
    unitNumber.trim().length < 1
  ) {
    throw new AppError(400, "unitNumber is required");
  }
  if (typeof monthlyRent !== "number" || monthlyRent < 0) {
    throw new AppError(400, "monthlyRent must be a non-negative number");
  }

  // Property must exist and belong to this landlord
  const [property] = await query(
    `SELECT property_id, landlord_id FROM properties WHERE property_id = ?`,
    [Number(propertyId)],
  );
  console.log("property", property);
  console.log("check", property.landlord_id !== req.user.userId);
  console.log("user", req.user.userId);
  if (!property) throw new AppError(404, "Property not found");
  if (Number(property[0].landlord_id) !== Number(req.user.userId)) {
    throw new AppError(403, "Forbidden");
  }

  try {
    const [result] = await query(
      `INSERT INTO units
         (property_id, unit_number, unit_name, unit_type,
          monthly_rent, description, status)
       VALUES (?, ?, ?, ?, ?, ?, 'UNOCCUPIED')`,
      [
        Number(propertyId),
        unitNumber.trim(),
        unitName,
        unitType,
        monthlyRent,
        description,
      ],
    );

    const unitId = result.insertId;

    await log(
      req.user.userId,
      "CREATE_UNIT",
      "units",
      unitId,
      JSON.stringify({
        propertyId: Number(propertyId),
        unitNumber: unitNumber.trim(),
      }),
    );

    const [created] = await query(
      `SELECT ${UNIT_SELECT} ${UNIT_JOINS} WHERE u.unit_id = ?`,
      [unitId],
    );

    res.status(201).json({
      data: {
        ...created,
        monthlyRent: Number(created.monthlyRent),
        activeLeaseCount: 0,
        isOccupied: false,
      },
    });
  } catch (err) {
    console.log(err);
    if (err.code === "ER_DUP_ENTRY") {
      throw new AppError(
        409,
        `Unit number "${unitNumber}" already exists on this property`,
        "DUPLICATE_UNIT_NUMBER",
      );
    }
    throw err;
  }
});

/* ================================================================ */
/* PATCH /api/v1/units/:id                (LANDLORD only, owner)    */
/* body: { unitNumber?, unitName?, unitType?, monthlyRent?,          */
/*         description? }                                           */
/* ================================================================ */
export const updateUnit = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid unit id");

  const [unit] = await query(
    `SELECT u.unit_id, u.property_id, p.landlord_id
       FROM units u
       JOIN properties p ON p.property_id = u.property_id
      WHERE u.unit_id = ?`,
    [id],
  );
  if (!unit) throw new AppError(404, "Unit not found");
  if (unit[0].landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");

  const { unitNumber, unitName, unitType, monthlyRent, description } = req.body;
  const sets = [];
  const params = [];

  if (unitNumber !== undefined) {
    if (typeof unitNumber !== "string" || unitNumber.trim().length < 1) {
      throw new AppError(400, "unitNumber must be a non-empty string");
    }
    sets.push("unit_number = ?");
    params.push(unitNumber.trim());
  }
  if (unitName !== undefined) {
    sets.push("unit_name = ?");
    params.push(unitName);
  }
  if (unitType !== undefined) {
    sets.push("unit_type = ?");
    params.push(unitType);
  }
  if (monthlyRent !== undefined) {
    if (typeof monthlyRent !== "number" || monthlyRent < 0) {
      throw new AppError(400, "monthlyRent must be a non-negative number");
    }
    sets.push("monthly_rent = ?");
    params.push(monthlyRent);
  }
  if (description !== undefined) {
    sets.push("description = ?");
    params.push(description);
  }

  if (!sets.length) throw new AppError(400, "No updatable fields provided");

  params.push(id);

  try {
    await query(
      `UPDATE units SET ${sets.join(", ")} WHERE unit_id = ?`,
      params,
    );
  } catch (err) {
    if (err.code === "ER_DUP_ENTRY") {
      throw new AppError(
        409,
        "Unit number already exists on this property",
        "DUPLICATE_UNIT_NUMBER",
      );
    }
    throw err;
  }

  await log(
    req.user.userId,
    "UPDATE_UNIT",
    "units",
    id,
    JSON.stringify({ fields: Object.keys(req.body) }),
  );

  const [updated] = await query(
    `SELECT ${UNIT_SELECT} ${UNIT_JOINS} WHERE u.unit_id = ?`,
    [id],
  );
  res.json({
    data: {
      ...updated,
      monthlyRent: Number(updated.monthlyRent),
      activeLeaseCount: Number(updated.activeLeaseCount),
      isOccupied: Number(updated.activeLeaseCount) > 0,
    },
  });
});

/* ================================================================ */
/* PATCH /api/v1/units/:id/status         (LANDLORD only, owner)    */
/* body: { status }                                                 */
/* Allowed transitions (manual):                                    */
/*   UNOCCUPIED       → UNDER_MAINTENANCE                            */
/*   UNDER_MAINTENANCE → UNOCCUPIED                                  */
/* Blocked:                                                          */
/*   any → OCCUPIED (only lease creation does this)                  */
/*   any → UNOCCUPIED while an ACTIVE lease exists                   */
/* ================================================================ */
export const updateUnitStatus = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid unit id");

  const { status } = req.body;
  if (!["OCCUPIED", "UNOCCUPIED", "UNDER_MAINTENANCE"].includes(status)) {
    throw new AppError(
      400,
      "status must be OCCUPIED, UNOCCUPIED, or UNDER_MAINTENANCE",
    );
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT u.unit_id, u.status AS currentStatus, p.landlord_id
         FROM units u
         JOIN properties p ON p.property_id = u.property_id
        WHERE u.unit_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!rows.length) throw new AppError(404, "Unit not found");
    const unit = rows[0];
    if (unit.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");

    // OCCUPIED can only be set by lease flow
    if (status === "OCCUPIED") {
      throw new AppError(
        409,
        "Unit status cannot be manually set to OCCUPIED — it is set by active leases",
        "MANUAL_OCCUPY_BLOCKED",
      );
    }

    // Check active lease for transitions away from OCCUPIED
    const [leaseRows] = await conn.execute(
      `SELECT COUNT(*) AS c FROM leases
        WHERE unit_id = ? AND lease_status = 'ACTIVE'`,
      [id],
    );
    const hasActiveLease = Number(leaseRows[0].c) > 0;

    if (hasActiveLease) {
      throw new AppError(
        409,
        "Unit has an ACTIVE lease — terminate the lease before changing status",
        "ACTIVE_LEASE_EXISTS",
      );
    }

    await conn.execute(`UPDATE units SET status = ? WHERE unit_id = ?`, [
      status,
      id,
    ]);

    await conn.commit();

    await log(
      req.user.userId,
      "UPDATE_UNIT_STATUS",
      "units",
      id,
      JSON.stringify({ from: unit.currentStatus, to: status }),
    );

    res.json({ data: { unitId: id, status } });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

/* ================================================================ */
/* DELETE /api/v1/units/:id               (LANDLORD only, owner)    */
/* Blocked if any lease (active or historical) references the unit.  */
/* Blocked if the unit is OCCUPIED.                                  */
/* ================================================================ */
export const deleteUnit = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid unit id");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT u.unit_id, u.status, p.landlord_id
         FROM units u
         JOIN properties p ON p.property_id = u.property_id
        WHERE u.unit_id = ?
        FOR UPDATE`,
      [id],
    );
    if (!rows.length) throw new AppError(404, "Unit not found");
    const unit = rows[0];
    if (unit.landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");

    if (unit.status === "OCCUPIED") {
      throw new AppError(
        409,
        "Cannot delete an OCCUPIED unit",
        "UNIT_OCCUPIED",
      );
    }

    const [leaseRows] = await conn.execute(
      `SELECT COUNT(*) AS c FROM leases WHERE unit_id = ?`,
      [id],
    );
    if (Number(leaseRows[0].c) > 0) {
      throw new AppError(
        409,
        `Cannot delete unit: it has ${leaseRows[0].c} lease(s) on record`,
        "UNIT_HAS_LEASES",
      );
    }

    await conn.execute(`DELETE FROM units WHERE unit_id = ?`, [id]);
    await conn.commit();

    await log(req.user.userId, "DELETE_UNIT", "units", id, null);
    res.status(204).send();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});
