// controllers/propertyController.js
import { pool, query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";

const PROPERTY_SELECT = `
  p.property_id   AS propertyId,
  p.landlord_id   AS landlordId,
  p.created_by    AS createdBy,
  p.property_name AS propertyName,
  p.description,
  p.created_at    AS createdAt,
  l.full_name     AS landlordName,
  l.email         AS landlordEmail,
  l.phone         AS landlordPhone,
  c.full_name     AS createdByName,
  (SELECT COUNT(*) FROM units u WHERE u.property_id = p.property_id) AS unitCount
`;

const PROPERTY_JOINS = `
  FROM properties p
  JOIN users l ON l.user_id = p.landlord_id
  JOIN users c ON c.user_id = p.created_by
`;

/* ================================================================ */
/* GET /api/v1/properties                                            */
/* Landlord: own properties only                                     */
/* Filters: ?search= &page= &limit=                                  */
/* Includes unit count per property                                  */
/* ================================================================ */
export const listProperties = asyncHandler(async (req, res) => {
  if (req.user.role !== "LANDLORD") {
    throw new AppError(403, "Only landlords can list properties");
  }

  const { search } = req.query;
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const limit = Math.min(
    100,
    Math.max(1, parseInt(req.query.limit || "20", 10)),
  );
  const offset = (page - 1) * limit;

  const where = ["p.landlord_id = ?"];
  const params = [req.user.userId];

  if (search) {
    where.push("(p.property_name LIKE ? OR p.description LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await query(
    `SELECT ${PROPERTY_SELECT} ${PROPERTY_JOINS} ${whereSql}
      ORDER BY p.created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM properties p ${whereSql}`,
    params,
  );

  res.json({
    data: rows.map((r) => ({ ...r, unitCount: Number(r.unitCount) })),
    meta: {
      page,
      limit,
      total: Number(total),
      pages: Math.ceil(Number(total) / limit),
    },
  });
});

/* ================================================================ */
/* GET /api/v1/properties/:id                                        */
/* Full detail with unit summary by status                          */
/* ================================================================ */
export const getProperty = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid property id");

  const [property] = await query(
    `SELECT ${PROPERTY_SELECT} ${PROPERTY_JOINS} WHERE p.property_id = ?`,
    [id],
  );
  if (!property) throw new AppError(404, "Property not found");

  if (req.user.role === "LANDLORD" && property.landlordId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  // Unit summary by status
  const unitStats = await query(
    `SELECT status, COUNT(*) AS count
       FROM units
      WHERE property_id = ?
      GROUP BY status`,
    [id],
  );
  const byStatus = { OCCUPIED: 0, UNOCCUPIED: 0, UNDER_MAINTENANCE: 0 };
  for (const s of unitStats) byStatus[s.status] = Number(s.count);

  res.json({
    data: {
      ...property,
      unitCount: Number(property.unitCount),
      unitStats: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        byStatus,
      },
    },
  });
});

/* ================================================================ */
/* GET /api/v1/properties/:id/units                                  */
/* Convenience — list units on a property (full unit list lives      */
/* in unit routes, but frontends find this shortcut useful)          */
/* ================================================================ */
export const listPropertyUnits = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid property id");

  // Ownership check
  const [property] = await query(
    `SELECT landlord_id FROM properties WHERE property_id = ?`,
    [id],
  );
  if (!property) throw new AppError(404, "Property not found");
  if (
    req.user.role === "LANDLORD" &&
    property.landlord_id !== req.user.userId
  ) {
    throw new AppError(403, "Forbidden");
  }

  const units = await query(
    `SELECT u.unit_id       AS unitId,
            u.property_id   AS propertyId,
            u.unit_number   AS unitNumber,
            u.unit_name     AS unitName,
            u.unit_type     AS unitType,
            u.monthly_rent  AS monthlyRent,
            u.description,
            u.status,
            u.created_at    AS createdAt,
            (SELECT COUNT(*) FROM leases l
              WHERE l.unit_id = u.unit_id AND l.lease_status = 'ACTIVE') AS activeLeaseCount
       FROM units u
      WHERE u.property_id = ?
      ORDER BY u.unit_number ASC`,
    [id],
  );

  res.json({
    data: units.map((u) => ({
      ...u,
      activeLeaseCount: Number(u.activeLeaseCount),
    })),
  });
});

/* ================================================================ */
/* POST /api/v1/properties                (LANDLORD only)           */
/* body: { propertyName, description? }                             */
/* landlordId defaults to actor; allow explicit for admin later      */
/* ================================================================ */
export const createProperty = asyncHandler(async (req, res) => {
  const { propertyName, description = null, landlordId } = req.body;

  if (
    !propertyName ||
    typeof propertyName !== "string" ||
    propertyName.trim().length < 2
  ) {
    throw new AppError(400, "propertyName is required (min 2 chars)");
  }

  const ownerId = landlordId ? Number(landlordId) : req.user.userId;

  // If actor specifies another landlordId, they must be a landlord
  if (ownerId !== req.user.userId) {
    const [owner] = await query(
      `SELECT user_id, role FROM users WHERE user_id = ? AND deleted_at IS NULL`,
      [ownerId],
    );
    if (!owner) throw new AppError(404, "Specified landlord not found");
    if (owner.role !== "LANDLORD")
      throw new AppError(400, "Specified owner is not a landlord");
  }

  const [result] = await query(
    `INSERT INTO properties (landlord_id, created_by, property_name, description)
     VALUES (?, ?, ?, ?)`,
    [ownerId, req.user.userId, propertyName.trim(), description],
  );

  const propertyId = result.insertId;

  await log(
    req.user.userId,
    "CREATE_PROPERTY",
    "properties",
    propertyId,
    JSON.stringify({ propertyName: propertyName.trim(), landlordId: ownerId }),
  );

  const [created] = await query(
    `SELECT ${PROPERTY_SELECT} ${PROPERTY_JOINS} WHERE p.property_id = ?`,
    [propertyId],
  );

  res.status(201).json({ data: created });
});

/* ================================================================ */
/* PATCH /api/v1/properties/:id           (LANDLORD only, owner)    */
/* body: { propertyName?, description? }                            */
/* ================================================================ */
export const updateProperty = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid property id");

  const [property] = await query(
    `SELECT property_id, landlord_id FROM properties WHERE property_id = ?`,
    [id],
  );
  if (!property) throw new AppError(404, "Property not found");
  if (property.landlord_id !== req.user.userId)
    throw new AppError(403, "Forbidden");

  const { propertyName, description } = req.body;
  const sets = [];
  const params = [];

  if (propertyName !== undefined) {
    if (typeof propertyName !== "string" || propertyName.trim().length < 2) {
      throw new AppError(400, "propertyName must be at least 2 chars");
    }
    sets.push("property_name = ?");
    params.push(propertyName.trim());
  }
  if (description !== undefined) {
    sets.push("description = ?");
    params.push(description);
  }
  if (!sets.length) throw new AppError(400, "No updatable fields provided");

  params.push(id);
  await query(
    `UPDATE properties SET ${sets.join(", ")} WHERE property_id = ?`,
    params,
  );

  await log(
    req.user.userId,
    "UPDATE_PROPERTY",
    "properties",
    id,
    JSON.stringify({ fields: Object.keys(req.body) }),
  );

  const [updated] = await query(
    `SELECT ${PROPERTY_SELECT} ${PROPERTY_JOINS} WHERE p.property_id = ?`,
    [id],
  );

  res.json({ data: updated });
});

/* ================================================================ */
/* DELETE /api/v1/properties/:id          (LANDLORD only, owner)    */
/* Blocked if property has ANY units. Landlord must remove units    */
/* first (soft-delete units is not supported yet — hard delete      */
/* only after removing active leases).                              */
/* ================================================================ */
export const deleteProperty = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid property id");

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [rows] = await conn.execute(
      `SELECT property_id, landlord_id FROM properties WHERE property_id = ? FOR UPDATE`,
      [id],
    );
    if (!rows.length) throw new AppError(404, "Property not found");
    if (rows[0].landlord_id !== req.user.userId)
      throw new AppError(403, "Forbidden");

    const [unitRows] = await conn.execute(
      `SELECT COUNT(*) AS c FROM units WHERE property_id = ?`,
      [id],
    );
    if (Number(unitRows[0].c) > 0) {
      throw new AppError(
        409,
        `Cannot delete property: it has ${unitRows[0].c} unit(s). Remove units first.`,
        "PROPERTY_HAS_UNITS",
      );
    }

    await conn.execute(`DELETE FROM properties WHERE property_id = ?`, [id]);
    await conn.commit();

    await log(req.user.userId, "DELETE_PROPERTY", "properties", id, null);
    res.status(204).send();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});
