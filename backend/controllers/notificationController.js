// controllers/notificationController.js
import { query } from "../config/db.js";
import asyncHandler from "../utils/asyncHandler.js";
import AppError from "../utils/AppError.js";
import { log } from "../services/auditService.js";

const NOTIF_SELECT = `
  notification_id AS notificationId,
  user_id         AS userId,
  type,
  title,
  message,
  is_read         AS isRead,
  reference_table AS referenceTable,
  reference_id    AS referenceId,
  created_at      AS createdAt
`;

/* ================================================================ */
/* GET /api/v1/notifications                                         */
/* Own notifications, newest first.                                  */
/* Filters: ?unread=true &type= &page= &limit=                       */
/* ================================================================ */
export const listNotifications = asyncHandler(async (req, res) => {
  const { unread, type } = req.query;
  const page = Math.max(1, parseInt(req.query.page || "1", 10));
  const limit = Math.min(
    100,
    Math.max(1, parseInt(req.query.limit || "20", 10)),
  );
  const offset = (page - 1) * limit;

  const where = ["user_id = ?"];
  const params = [req.user.userId];

  if (unread === "true") where.push("is_read = 0");
  if (unread === "false") where.push("is_read = 1");
  if (type) {
    where.push("type = ?");
    params.push(type);
  }

  const whereSql = `WHERE ${where.join(" AND ")}`;

  const [rows] = await query(
    `SELECT ${NOTIF_SELECT} FROM notifications ${whereSql}
      ORDER BY created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset],
  );

  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM notifications ${whereSql}`,
    params,
  );

  res.json({
    data: rows,
    meta: {
      page,
      limit,
      total: Number(total),
      pages: Math.ceil(Number(total) / limit),
    },
  });
});

/* ================================================================ */
/* GET /api/v1/notifications/unread-count                            */
/* Lightweight badge counter — polled by frontend.                   */
/* ================================================================ */
export const getUnreadCount = asyncHandler(async (req, res) => {
  const [rows] = await query(
    `SELECT COUNT(*) AS unread FROM notifications WHERE user_id = ? AND is_read = 0`,
    [req.user.userId],
  );
  const row = rows[0];
  res.json({ data: { unread: Number(row.unread) } });
});

/* ================================================================ */
/* GET /api/v1/notifications/:id                                     */
/* ================================================================ */
export const getNotification = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid notification id");

  const [rows] = await query(
    `SELECT ${NOTIF_SELECT} FROM notifications WHERE notification_id = ? AND user_id = ?`,
    [id, req.user.userId],
  );
  const row = rows[0];
  if (!row) throw new AppError(404, "Notification not found");

  res.json({ data: row });
});

/* ================================================================ */
/* PATCH /api/v1/notifications/:id/read                              */
/* Marks single notification as read (idempotent).                  */
/* ================================================================ */
export const markAsRead = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid notification id");

  const [result] = await query(
    `UPDATE notifications SET is_read = 1
      WHERE notification_id = ? AND user_id = ? AND is_read = 0`,
    [id, req.user.userId],
  );

  // Row exists but was already read → return success without update
  if (result.affectedRows === 0) {
    const [existsRows] = await query(
      `SELECT notification_id, is_read FROM notifications
        WHERE notification_id = ? AND user_id = ?`,
      [id, req.user.userId],
    );
    if (!existsRows.length) throw new AppError(404, "Notification not found");
  }

  res.json({ data: { notificationId: id, isRead: true } });
});

/* ================================================================ */
/* PATCH /api/v1/notifications/read-all                              */
/* Bulk mark all own unread as read.                                */
/* ================================================================ */
export const markAllAsRead = asyncHandler(async (req, res) => {
  const [result] = await query(
    `UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`,
    [req.user.userId],
  );

  await log(
    req.user.userId,
    "MARK_ALL_NOTIFICATIONS_READ",
    "notifications",
    null,
    JSON.stringify({ affected: result.affectedRows }),
  );

  res.json({ data: { markedRead: result.affectedRows } });
});

/* ================================================================ */
/* DELETE /api/v1/notifications/:id                                  */
/* Hard delete own notification.                                    */
/* ================================================================ */
export const deleteNotification = asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0)
    throw new AppError(400, "Invalid notification id");

  const [result] = await query(
    `DELETE FROM notifications WHERE notification_id = ? AND user_id = ?`,
    [id, req.user.userId],
  );
  if (result.affectedRows === 0)
    throw new AppError(404, "Notification not found");

  res.status(204).send();
});

/* ================================================================ */
/* DELETE /api/v1/notifications                                      */
/* Bulk delete own read notifications (cleanup).                    */
/* ================================================================ */
export const clearReadNotifications = asyncHandler(async (req, res) => {
  const [result] = await query(
    `DELETE FROM notifications WHERE user_id = ? AND is_read = 1`,
    [req.user.userId],
  );
  res.json({ data: { deleted: result.affectedRows } });
});
