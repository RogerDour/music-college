// server/routes/availability.js

/**
 * Availability Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Manage teacher/user weekly availability patterns, one-off
 *   availability exceptions (specific date slots), and global
 *   holidays (admin-managed) for the scheduling engine.
 *
 * Key Concepts:
 *   - weeklyRules: [{ day: 0..6 (Sun..Sat), start: "HH:mm", end: "HH:mm" }]
 *   - exceptions:  [{ date: ISODateString, slots: [{ start: ISO, end: ISO }] }]
 *     * "exceptions" allow replacing / specifying availability for a single date.
 *   - holidays:    [{ _id, date: 00:00 local of that day, title }]
 *
 * Auth:
 *   - /me endpoints: any authenticated user (their own availability)
 *   - /:userId read: self or admin
 *   - /holidays: admin only
 *
 * Realtime:
 *   Emits "availability:update" (best-effort) via Socket.IO when data changes,
 *   so clients can refresh cached availability.
 */

const express = require("express");
const mongoose = require("mongoose");
const { authenticate, authorize } = require("../middleware/auth");
const Availability = require("../models/Availability");
const Holiday = require("../models/Holiday");

const router = express.Router();

// ---------------------------------------------------------------
// helpers
// ---------------------------------------------------------------

/**
 * Quick HH:mm validator (24h clock, zero-padded).
 * @param {string} s
 * @returns {boolean}
 */
const isValidHHMM = (s) => /^\d{2}:\d{2}$/.test(String(s || ""));

/**
 * Normalize any date-like input to local midnight (00:00:00.000).
 * Used to store holidays as day-only values (local calendar semantics).
 * @param {string|number|Date} d
 * @returns {Date|null} local midnight date or null when invalid
 */
function normalizeLocalDay(d) {
  const x = new Date(d);
  if (isNaN(x)) return null;
  return new Date(x.getFullYear(), x.getMonth(), x.getDate(), 0, 0, 0, 0);
}

/**
 * Validate weekly rules payload.
 * @param {Array<{day:number,start:string,end:string}>} rules
 * @returns {string|null} error message or null if valid
 */
function validateWeeklyRules(rules = []) {
  if (!Array.isArray(rules)) return "weeklyRules must be an array";
  for (const r of rules) {
    const day = Number(r?.day);
    if (!Number.isInteger(day) || day < 0 || day > 6) return "weeklyRules[].day must be 0..6";
    if (!isValidHHMM(r?.start) || !isValidHHMM(r?.end)) return "weeklyRules[].start/end must be HH:mm";
  }
  return null;
}

/**
 * Validate one-off exceptions (date-scoped availability).
 * @param {Array<{date:string,slots:Array<{start:string,end:string}>}>} exceptions
 * @returns {string|null} error message or null if valid
 */
function validateExceptions(exceptions = []) {
  if (!Array.isArray(exceptions)) return "exceptions must be an array";
  for (const ex of exceptions) {
    const date = new Date(ex?.date);
    if (isNaN(date)) return "exceptions[].date must be a valid date";
    if (!Array.isArray(ex?.slots)) return "exceptions[].slots must be an array";
    for (const s of ex.slots) {
      const st = new Date(s?.start), en = new Date(s?.end);
      if (isNaN(st) || isNaN(en)) return "exceptions[].slots[].start/end must be valid dates";
      if (en <= st) return "exceptions[].slots[].end must be after start";
    }
  }
  return null;
}

// ---------------------------------------------------------------
// Availability (self) - legacy compat POST / and modern /me
// ---------------------------------------------------------------

/**
 * POST /api/availability
 * Upsert *my* availability (compat endpoint).
 * Body:
 *   {
 *     weeklyRules: [{ day, start, end }],
 *     exceptions:  [{ date, slots: [{start,end}]}]
 *   }
 */
router.post("/", authenticate, async (req, res) => {
  const { weeklyRules, exceptions } = req.body || {};

  // Validate payloads early; return 400 if invalid
  const wrErr = validateWeeklyRules(weeklyRules || []);
  if (wrErr) return res.status(400).json({ error: wrErr });

  const exErr = validateExceptions(exceptions || []);
  if (exErr) return res.status(400).json({ error: exErr });

  // Upsert availability for the authenticated user
  const doc = await Availability.findOneAndUpdate(
    { userId: req.user.id },
    { $set: { weeklyRules, exceptions }, $setOnInsert: { userId: req.user.id } },
    { new: true, upsert: true }
  );

  // Notify clients (best-effort; ignore failures)
  try {
    const io = req.app.get("io");
    if (io) io.emit("availability:update", { userId: req.user.id, type: "self" });
  } catch {}

  res.json(doc);
});

// ---------------------------------------------------------------
// Holidays (admin) - global blackout / info days
// ---------------------------------------------------------------

/**
 * GET /api/availability/holidays
 * Admin: list all holidays sorted by date asc.
 */
router.get("/holidays", authenticate, authorize("admin"), async (req, res) => {
  const list = await Holiday.find({}).sort({ date: 1 }).lean();
  res.json({ holidays: list });
});

/**
 * POST /api/availability/holidays
 * Admin: Upsert multiple holidays by normalized local date.
 * Body:
 *   {
 *     holidays: [{ date, label? | title? }]
 *   }
 * Notes:
 *   - date is normalized to local midnight to represent the *day*.
 *   - idempotent: posting same date updates title.
 */
router.post("/holidays", authenticate, authorize("admin"), async (req, res) => {
  try {
    const { holidays = [] } = req.body || {};
    if (!Array.isArray(holidays)) {
      return res.status(400).json({ error: "holidays must be an array" });
    }

    // Upsert each holiday by normalized day
    await Promise.all(
      holidays.map(async (h) => {
        const day = normalizeLocalDay(h?.date);
        if (!day) return; // skip invalid
        await Holiday.updateOne(
          { date: day },
          { $set: { date: day, title: (h?.label || h?.title || "").trim() } },
          { upsert: true, runValidators: true }
        );
      })
    );

    // Return the fresh list
    const list = await Holiday.find({}).sort({ date: 1 }).lean();

    // Notify clients to refresh (best-effort)
    try {
      const io = req.app.get("io");
      if (io) io.emit("availability:update", { type: "holiday" });
    } catch {}

    res.json({ ok: true, holidays: list });
  } catch (e) {
    console.error("POST /availability/holidays error:", e);
    res.status(500).json({ error: "Server error", details: e.message });
  }
});

/**
 * DELETE /api/availability/holidays/:id
 * Admin: remove a single holiday by id.
 */
router.delete("/holidays/:id", authenticate, authorize("admin"), async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({ error: "Invalid holiday id" });
    }

    const r = await Holiday.deleteOne({ _id: id });
    if (r.deletedCount === 0) return res.status(404).json({ error: "Holiday not found" });

    // Return remaining holidays for convenience
    const list = await Holiday.find({}).sort({ date: 1 }).lean();

    // Notify clients (best-effort)
    try {
      const io = req.app.get("io");
      if (io) io.emit("availability:update", { type: "holiday" });
    } catch {}

    res.json({ ok: true, holidays: list });
  } catch (e) {
    console.error("DELETE /availability/holidays/:id error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

/**
 * DELETE /api/availability/holidays
 * Admin: clear all holidays.
 */
router.delete("/holidays", authenticate, authorize("admin"), async (req, res) => {
  try {
    await Holiday.deleteMany({});

    // Notify clients (best-effort)
    try {
      const io = req.app.get("io");
      if (io) io.emit("availability:update", { type: "holiday" });
    } catch {}

    res.json({ ok: true, holidays: [] });
  } catch (e) {
    console.error("DELETE /availability/holidays error:", e);
    res.status(500).json({ error: "Server error" });
  }
});

// ---------------------------------------------------------------
// Availability (self) - modern /me endpoints
// ---------------------------------------------------------------

/**
 * GET /api/availability/me
 * Get my availability (weeklyRules, exceptions).
 * Returns a default empty structure if none exists yet.
 */
router.get("/me", authenticate, async (req, res) => {
  const doc = await Availability.findOne({ userId: req.user.id }).lean();

  // Keep response aligned with schema; avoid returning unknown fields
  res.json(doc || { userId: req.user.id, weeklyRules: [], exceptions: [] });
});

/**
 * PUT /api/availability/me
 * Upsert my availability (partial or full).
 * Body (any of the following keys are accepted):
 *   {
 *     weeklyRules?: [{ day, start, end }],
 *     exceptions?:  [{ date, slots: [{start,end}]}]
 *   }
 */
router.put("/me", authenticate, async (req, res) => {
  const { weeklyRules, exceptions } = req.body || {};

  const wrErr = validateWeeklyRules(weeklyRules || []);
  if (wrErr) return res.status(400).json({ error: wrErr });

  const exErr = validateExceptions(exceptions || []);
  if (exErr) return res.status(400).json({ error: exErr });

  // Build $set with only arrays that were actually provided
  const update = {
    ...(Array.isArray(weeklyRules) ? { weeklyRules } : {}),
    ...(Array.isArray(exceptions) ? { exceptions } : {}),
  };

  const doc = await Availability.findOneAndUpdate(
    { userId: req.user.id },
    { $set: update, $setOnInsert: { userId: req.user.id } },
    { new: true, upsert: true }
  );

  // Notify clients to refresh cached availability (best-effort)
  try {
    const io = req.app.get("io");
    if (io) io.emit("availability:update", { userId: req.user.id, type: "self" });
  } catch {}

  res.json(doc);
});

// ---------------------------------------------------------------
// Availability (admin or self) - read by userId
// ---------------------------------------------------------------

/**
 * GET /api/availability/:userId
 * Read availability for any user:
 *   - Allowed if requester is that user, or has role "admin".
 */
router.get("/:userId", authenticate, async (req, res) => {
  const { userId } = req.params;
  const isSelf = String(userId) === String(req.user.id);

  if (!isSelf && req.user.role !== "admin") {
    return res.status(403).json({ error: "Forbidden" });
  }

  const doc = await Availability.findOne({ userId }).lean();
  res.json(doc || { userId, weeklyRules: [], exceptions: [] });
});

module.exports = router;
