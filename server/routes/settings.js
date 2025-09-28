// server/routes/settings.js

/**
 * Global Settings Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Read/update global operating hours for the app (e.g., booking UI).
 *
 * Endpoints:
 *   GET  /api/settings/hours        → admin/teacher/student
 *     - Returns the most recent GlobalSettings document (by updatedAt)
 *       or a default fallback if none exists:
 *         { openHour: 9, closeHour: 21, daysOpen: [0..6] }
 *
 *   PUT  /api/settings/hours        → admin
 *     - Creates a NEW GlobalSettings record with provided hours.
 *       (Note: this intentionally does NOT update in-place; history accumulates.)
 *
 * Realtime:
 *   - After PUT, emits a best-effort pushNotification to the current admin user.
 *
 * Model (assumed):
 *   GlobalSettings {
 *     openHour: number,  // 0..23
 *     closeHour: number, // 0..23
 *     daysOpen: number[] // subset of [0..6], 0=Sun
 *     createdAt, updatedAt
 *   }
 */

const express = require("express");
const { authenticate, authorize } = require("../middleware/auth");
const GlobalSettings = require("../models/GlobalSettings");
const { pushNotification } = require("../services/notify");

const router = express.Router();

/**
 * GET /api/settings/hours
 * Return latest global hours (or a sensible default).
 * Auth: admin | teacher | student
 */
router.get(
  "/hours",
  authenticate,
  authorize("admin", "teacher", "student"),
  async (req, res) => {
    const latest = await GlobalSettings.findOne().sort({ updatedAt: -1 }).lean();
    res.json(
      latest || { openHour: 9, closeHour: 21, daysOpen: [0, 1, 2, 3, 4, 5, 6] }
    );
  }
);

/**
 * PUT /api/settings/hours
 * Create a new settings record (append-only semantics).
 * Body: { openHour=9, closeHour=21, daysOpen=[0..6] }
 * Auth: admin
 *
 * Note:
 *   - This creates a *new* doc each time; consumers should always read the latest.
 *   - If you want true update-in-place, switch to findOneAndUpdate with sort+upsert.
 */
router.put(
  "/hours",
  authenticate,
  authorize("admin"),
  async (req, res) => {
    const {
      openHour = 9,
      closeHour = 21,
      daysOpen = [0, 1, 2, 3, 4, 5, 6],
    } = req.body || {};

    const doc = await GlobalSettings.create({ openHour, closeHour, daysOpen });
    res.json(doc);

    // Best-effort notify (non-blocking)
    try {
      const io = req.app.get("io");
      if (io) {
        await pushNotification(io, {
          userId: req.user.id,
          type: "system",
          title: "Global hours updated",
          body: `Open: ${openHour}, Close: ${closeHour}`,
        });
      }
    } catch (e) {
      // swallow any push errors to avoid failing the request
    }
  }
);

module.exports = router;
