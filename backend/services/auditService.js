// services/auditService.js
import { query } from "../config/db.js";

/**
 * Fire-and-forget audit log. Never throws — must not break the request.
 */
export async function log(
  userId,
  action,
  table,
  recordId = null,
  details = null,
) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, action, table_affected, record_id, details)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, action, table, recordId, details],
    );
  } catch (err) {
    console.error("[audit] failed:", err.message);
  }
}
