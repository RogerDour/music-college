// server/routes/notifications.js

/**
 * Notification Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Fetch and update user notifications (e.g., lesson booked/cancelled,
 *   admin messages, system alerts).
 *
 * Endpoints:
 *   GET  /api/notifications
 *     - Returns up to 100 most-recent notifications for the logged-in user
 *   POST /api/notifications/:id/read
 *     - Marks a single notification as read (idempotent)
 *
 * Auth:
 *   - All routes require authentication. Each query is scoped to req.user.id.
 *
 * Model shape (assumed):
 *   Notification {
 *     _id,
 *     userId: ObjectId,
 *     type: string,            // e.g., "lesson_booked", "lesson_cancelled"
 *     title?: string,
 *     body?: string,
 *     data?: object,           // e.g., { lessonId }
 *     isRead: boolean,
 *     createdAt: Date,
 *     updatedAt: Date
 *   }
 */

const express = require("express");
const { authenticate } = require("../middleware/auth");
const Notification = require("../models/Notification");

const router = express.Router();

/**
 * GET /api/notifications
 * Return up to 100 most recent notifications for the authenticated user.
 * Sorted by createdAt descending so newest appear first.
 */
router.get("/", authenticate, async (req, res) => {
  const items = await Notification.find({ userId: req.user.id })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.json(items);
});

/**
 * POST /api/notifications/:id/read
 * Mark a single notification as read for the authenticated user.
 * Idempotent: calling again keeps isRead=true.
 */
router.post("/:id/read", authenticate, async (req, res) => {
  await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user.id }, // ensure user owns this notification
    { isRead: true }
  );

  res.json({ ok: true });
});

module.exports = router;
