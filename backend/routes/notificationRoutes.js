// routes/notificationRoutes.js
import { Router } from "express";
import {
  listNotifications,
  getUnreadCount,
  getNotification,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  clearReadNotifications,
} from "../controllers/notificationController.js";

const router = Router();

// Static paths FIRST — must come before /:id
router.get("/unread-count", getUnreadCount);
router.patch("/read-all", markAllAsRead);
router.delete("/", clearReadNotifications);

router.get("/", listNotifications);
router.get("/:id", getNotification);
router.patch("/:id/read", markAsRead);
router.delete("/:id", deleteNotification);

export default router;
