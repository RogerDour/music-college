// server/routes/alerts.js
const express = require("express");
const { authenticate } = require("../middleware/auth");
const Alert = require("../models/Alert");

const router = express.Router();

/**
 * GET /api/alerts
 * Fetch all alerts for the currently logged-in user.
 * - Requires authentication
 * - Sorted newest → oldest
 */
router.get("/", authenticate, async (req, res) => {
  try {
    const items = await Alert.find({ userId: req.user.id })
      .sort({ createdAt: -1 }) // newest first
      .lean(); // return plain JS objects instead of Mongoose docs
    res.json(items);
  } catch (err) {
    console.error("Error fetching alerts:", err);
    res.status(500).json({ error: "Failed to load alerts" });
  }
});

/**
 * POST /api/alerts/:id/seen
 * Mark a specific alert as "seen" for this user.
 * - Requires authentication
 * - Ensures the alert belongs to this user
 */
router.post("/:id/seen", authenticate, async (req, res) => {
  try {
    await Alert.findOneAndUpdate(
      { _id: req.params.id, userId: req.user.id }, // match user’s own alert
      { seen: true }
    );
    res.json({ ok: true });
  } catch (err) {
    console.error("Error marking alert as seen:", err);
    res.status(500).json({ error: "Failed to update alert" });
  }
});

module.exports = router;
