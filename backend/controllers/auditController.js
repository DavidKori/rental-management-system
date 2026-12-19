// controllers/auditController.js
import { query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";

const AUDIT_SELECT = `
  a.log_id         AS logId,
  a.user_id        AS userId,
  a.action,
  a.table_affected AS tableAffected,
  a.record_id      AS recordId,
  a.details,
  a.created_at     AS createdAt,
  u.full_name      AS userName,
  u.email          AS userEmail,
  u.role           AS userRole
`;

const AUDIT_JOINS = `
  FROM audit_logs a
  LEFT JOIN users u ON u.user_id = a.user_id
`;

/* ================================================================ */
/* GET /api/v1/audit-logs                                            */
/* Landlord-only. Shows entries where the actor is the landlord.     */
/* Filters: ?userId= &action= &tableAffected= &recordId=            */
/*          ?from= &to= &page= &limit=                               */
/* ================================================================ */
export const listAuditLogs = asyncHandler(async (req, res) => {
  const { userId, action, tableAffected, recordId, from, to } = req.query;
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const limit = Math.min(
    200,
    Math.max(1, parseInt(req.query.limit || "50", 10)),
  );
  const offset = (page - 1) * limit;

  // Scope: own actions only
  const where = ["a.user_id = ?"];
  const params = [req.user.userId];

  // Optional: narrow further to another user (useful if landlord is super-admin
  // of their tenants — only allow filtering to themselves for now)
  if (userId && Number(userId) !== req.user.userId) {
    // A landlord can only filter to themselves — they can't see other landlords' logs
    throw new AppError(403, "Cannot view another user's audit logs");
  }

  if (action) {
    where.push("a.action = ?");
    params.push(action);
  }
  if (tableAffected) {
    where.push("a.table_affected = ?");
    params.push(tableAffected);
  }
  if (recordId) {
    where.push("a.record_id = ?");
    params.push(Number(recordId));
  }
  if (from) {
    where.push("DATE(a.created_at) >= ?");
    params.push(from);
  }
  if (to) {
    where.push("DATE(a.created_at) <= ?");
    params.push(to);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await query(
    `SELECT ${AUDIT_SELECT} ${AUDIT_JOINS} ${whereSql}
      ORDER BY a.created_at DESC, a.log_id DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM audit_logs a ${whereSql}`,
    params,
  );

  // Details is stored as JSON text — parse it for the client
  const data = rows.map((r) => ({
    ...r,
    details: safeJsonParse(r.details),
  }));

  res.json({
    data,
    meta: {
      page,
      limit,
      total: Number(total),
      pages: Math.ceil(Number(total) / limit),
    },
  });
});

/* ================================================================ */
/* GET /api/v1/audit-logs/:id                                        */
/* Single entry detail                                               */
/* ================================================================ */
export const getAuditLog = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid audit log id");

  const [row] = await query(
    `SELECT ${AUDIT_SELECT} ${AUDIT_JOINS} WHERE a.log_id = ?`,
    [id],
  );
  if (!row) throw new AppError(404, "Audit log entry not found");

  // Landlord can only see own entries
  if (row.userId !== req.user.userId) {
    throw new AppError(403, "Forbidden");
  }

  res.json({
    data: { ...row, details: safeJsonParse(row.details) },
  });
});

/* ================================================================ */
/* GET /api/v1/audit-logs/summary                                    */
/* Landlord dashboard widget — counts per action / table / day      */
/* ================================================================ */
export const getAuditSummary = asyncHandler(async (req, res) => {
  const { from, to } = req.query;

  const where = ["a.user_id = ?"];
  const params = [req.user.userId];

  if (from) {
    where.push("DATE(a.created_at) >= ?");
    params.push(from);
  }
  if (to) {
    where.push("DATE(a.created_at) <= ?");
    params.push(to);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const byAction = await query(
    `SELECT a.action, COUNT(*) AS count
       FROM audit_logs a ${whereSql}
      GROUP BY a.action
      ORDER BY count DESC`,
    params,
  );

  const byTable = await query(
    `SELECT a.table_affected AS tableAffected, COUNT(*) AS count
       FROM audit_logs a ${whereSql}
      GROUP BY a.table_affected
      ORDER BY count DESC`,
    params,
  );

  const byDay = await query(
    `SELECT DATE(a.created_at) AS day, COUNT(*) AS count
       FROM audit_logs a ${whereSql}
      GROUP BY DATE(a.created_at)
      ORDER BY day DESC
      LIMIT 30`,
    params,
  );

  const [total] = await query(
    `SELECT COUNT(*) AS total FROM audit_logs a ${whereSql}`,
    params,
  );

  res.json({
    data: {
      total: Number(total.total),
      byAction: byAction.map((r) => ({
        action: r.action,
        count: Number(r.count),
      })),
      byTable: byTable.map((r) => ({
        tableAffected: r.tableAffected,
        count: Number(r.count),
      })),
      byDay: byDay.map((r) => ({ day: r.day, count: Number(r.count) })),
    },
  });
});

/* ---------------------------------------------------------------- */
/* Helper: safely parse details (may be null, may be malformed JSON) */
/* ---------------------------------------------------------------- */
function safeJsonParse(str) {
  if (!str) return null;
  try {
    return JSON.parse(str);
  } catch {
    return str; // return raw string if not JSON
  }
}
