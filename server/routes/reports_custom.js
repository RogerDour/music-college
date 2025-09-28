// server/routes/reports_custom.js

/**
 * Custom Report Presets Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Allow each user to save, list, and delete their own named
 *   report presets (serialized filter objects used by report UIs).
 *
 * Auth:
 *   - All endpoints require authentication and are scoped to req.user.id.
 *
 * Endpoints:
 *   GET    /api/reports-custom
 *     → list my presets (most recently updated first)
 *
 *   POST   /api/reports-custom
 *     → upsert a preset by name for me
 *        Body: { name: string, filters?: object }
 *        Notes: Upserts on (userId, name) so saving the same name overwrites filters.
 *
 *   DELETE /api/reports-custom/:name
 *     → delete my preset by name
 *
 * Data model (assumed):
 *   ReportPreset {
 *     _id,
 *     userId: ObjectId,
 *     name: string,          // unique per user
 *     filters: object,       // arbitrary JSON the reporting UI understands
 *     createdAt, updatedAt   // if timestamps enabled on the schema
 *   }
 */

const express = require("express");
const { authenticate } = require("../middleware/auth");
const ReportPreset = require("../models/ReportPreset");

const router = express.Router();

/**
 * GET /api/reports-custom
 * Return current user's presets, newest first.
 */
router.get("/", authenticate, async (req, res) => {
  const items = await ReportPreset.find({ userId: req.user.id })
    .sort({ updatedAt: -1 })
    .lean();

  res.json(items);
});

/**
 * POST /api/reports-custom
 * Create or update (upsert) a preset by name for the current user.
 * Body:
 *   { name: string, filters?: object }
 */
router.post("/", authenticate, async (req, res) => {
  const { name, filters = {} } = req.body || {};
  if (!name) return res.status(400).json({ error: "name required" });

  const doc = await ReportPreset.findOneAndUpdate(
    { userId: req.user.id, name },   // upsert key
    { filters },                     // set new filters
    { upsert: true, new: true }      // return the updated/created doc
  );

  res.json(doc);
});

/**
 * DELETE /api/reports-custom/:name
 * Delete one preset by its name for the current user.
 */
router.delete("/:name", authenticate, async (req, res) => {
  await ReportPreset.findOneAndDelete({
    userId: req.user.id,
    name: req.params.name,
  });

  res.json({ ok: true });
});

module.exports = router;
