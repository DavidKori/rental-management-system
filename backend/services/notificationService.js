// services/notificationService.js
import { query } from "../config/db.js";

/**
 * Insert a notification row. Fire-and-forget: never throws.
 * @param {number} userId
 * @param {string} type  — MAINTENANCE | PAYMENT | LEASE | TENANCY_REQUEST | DEPOSIT | SYSTEM
 * @param {string} title
 * @param {string} message
 * @param {string|null} referenceTable
 * @param {number|null} referenceId
 */
export async function notify(
  userId,
  type,
  title,
  message,
  referenceTable = null,
  referenceId = null,
) {
  try {
    await query(
      `INSERT INTO notifications (user_id, type, title, message, reference_table, reference_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, type, title, message, referenceTable, referenceId],
    );
  } catch (err) {
    console.error("[notify] failed:", err.message);
  }
}
