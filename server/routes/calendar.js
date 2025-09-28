// server/routes/calendar.js

/**
 * Calendar Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Build a unified "My Calendar" feed for the authenticated user
 *   by merging:
 *     - Lessons where the user is the teacher or the student
 *     - Global holidays (all-day)
 *     - Course enrollment reminders (no specific time)
 *
 * Endpoint:
 *   GET /api/calendar/my?from=ISO&to=ISO
 *
 * Query params:
 *   - from (optional, ISO date): lower bound (inclusive) for date filtering
 *   - to   (optional, ISO date): upper bound (inclusive) for date filtering
 *
 * Security:
 *   - Requires authentication (uses req.user.id).
 *
 * Time semantics:
 *   - Lesson `date` is treated as the start time (Date).
 *   - Lesson end = start + duration (minutes, default 60).
 *   - Holidays are stored by *day* (local midnight) and returned as all-day entries.
 *
 * Response shape:
 *   {
 *     ok: true,
 *     events: Array<{
 *       type: "lesson" | "holiday" | "course",
 *       id: string,
 *       title: string,
 *       start: Date|null,   // null for "course" reminders
 *       end: Date|null,     // null for "course" reminders
 *       allDay?: boolean,   // true for holidays
 *       courseId?: string|null,
 *       meta?: { teacherId: string, studentId: string }
 *     }>
 *   }
 */

const express = require("express");
const router = express.Router();
const { authenticate } = require("../middleware/auth");
const Lesson = require("../models/Lesson");
const Holiday = require("../models/Holiday");
const Enrollment = require("../models/Enrollment");

/**
 * GET /api/calendar/my
 * Aggregate personal calendar events: lessons, holidays, enrollments.
 */
router.get("/my", authenticate, async (req, res) => {
  try {
    const { from, to } = req.query;

    // ------------------------------------------------------------
    // Build a date range for queries if provided
    // NOTE: Uses Date() parsing of ISO strings.
    //       Both sides are inclusive via $gte/$lte.
    // ------------------------------------------------------------
    const range = {};
    if (from) range.$gte = new Date(from);
    if (to)   range.$lte = new Date(to);

    // ------------------------------------------------------------
    // Lessons where the authenticated user is teacher or student
    // Status: exclude "cancelled"
    // Optional date filter on Lesson.date when from/to are present
    // ------------------------------------------------------------
    const lessonQ = {
      ...(from || to ? { date: range } : {}),
      $or: [{ teacherId: req.user.id }, { studentId: req.user.id }],
      status: { $ne: "cancelled" },
    };

    // ------------------------------------------------------------
    // Parallel fetch:
    // - lessons (time-ranged if requested)
    // - holidays (all-day; time-ranged if requested)
    // - my course enrollments (for reminder items)
    //   Only approved or waitlisted enrollments are included
    // ------------------------------------------------------------
    const [lessons, holidays, myEnrolls] = await Promise.all([
      Lesson.find(lessonQ).lean(),
      Holiday.find(from || to ? { date: range } : {}).lean(),
      Enrollment.find({
        userId: req.user.id,
        status: { $in: ["approved", "waitlisted"] },
      })
        .populate("courseId", "title") // course title for display
        .lean(),
    ]);

    const events = [];

    // ------------------------------------------------------------
    // Lessons → timed events
    // - Compute end = start + duration(mins) [default 60]
    // - Include courseId if exists + teacher/student in meta
    // ------------------------------------------------------------
    for (const l of lessons) {
      const start = new Date(l.date);
      const end = new Date(start.getTime() + (l.duration || 60) * 60000);

      events.push({
        type: "lesson",
        id: String(l._id),
        title: l.title || "Lesson",
        start,
        end,
        courseId: l.courseId || null,
        meta: { teacherId: l.teacherId, studentId: l.studentId },
      });
    }

    // ------------------------------------------------------------
    // Holidays → all-day events
    // - Stored at local midnight; we return [dayStart, dayStart + 1 day)
    // - Note: some code uses Holiday.title; here we read h.label fallback.
    //   This preserves current behavior; ensure the model uses one consistently.
    // ------------------------------------------------------------
    for (const h of holidays) {
      const dayStart = new Date(h.date);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      events.push({
        type: "holiday",
        id: String(h._id),
        title: h.label || "Holiday", // keep as-is to avoid behavior change
        start: dayStart,
        end: dayEnd,
        allDay: true,
      });
    }

    // ------------------------------------------------------------
    // Course enrollments → reminder items (no specific time)
    // - Useful to show memberships on the calendar sidebar/list
    // ------------------------------------------------------------
    for (const e of myEnrolls) {
      events.push({
        type: "course",
        id: `course-${e._id}`,
        title: `Enrolled: ${e.courseId?.title || "Course"}`,
        start: null,
        end: null,
        allDay: false,
      });
    }

    res.json({ ok: true, events });
  } catch (err) {
    console.error("GET /api/calendar/my error:", err);
    res.status(500).json({ error: "Failed to load calendar" });
  }
});

module.exports = router;
