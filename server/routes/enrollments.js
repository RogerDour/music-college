// server/routes/enrollments.js

/**
 * Enrollment Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Manage enrollments to courses: enroll/unenroll, list my enrollments,
 *   view rosters, update status (approve/reject/waitlist/pending),
 *   and fetch counts per course.
 *
 * Terminology:
 *   - "approved": enrolled (counts toward capacity)
 *   - "waitlisted": class full; queued
 *   - "pending": student applied; awaiting staff decision
 *   - "rejected": denied enrollment
 *
 * AuthZ overview:
 *   - POST /        → any authenticated user can enroll themselves;
 *                     staff (admin/teacher) can enroll others
 *   - DELETE /:id   → enrollment owner or staff
 *   - GET /my       → enrollment owner
 *   - GET /roster/:courseId → staff only (admin/teacher)
 *   - PATCH /:id    → staff only (admin/teacher)
 *   - GET /count    → any authenticated user (used by UI to show capacity usage)
 *
 * Notes:
 *   - Capacity logic:
 *       * If Course.capacity is a number, only "approved" enrollments count.
 *       * Students default to "pending". If class is full, they go "waitlisted".
 *       * Staff-created enrollments skip queue and are "approved".
 *   - approvedAt:
 *       * Set only when transitioning to "approved".
 *   - Concurrency:
 *       * The capacity check is not transactional. In high-concurrency cases,
 *         two approvals might slip past capacity. Consider a transactional
 *         approach or unique index + post-check if you need strict limits.
 */

const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Enrollment = require("../models/Enrollment");
const Course = require("../models/Course");
const { authenticate } = require("../middleware/auth");

/**
 * Extract authenticated user id as string (supports either _id or id).
 * @param {import("express").Request} req
 * @returns {string}
 */
function uid(req) {
  return String(req?.user?._id || req?.user?.id || "");
}

/**
 * Count approved enrollments for a course.
 * @param {string|mongoose.Types.ObjectId} courseId
 * @returns {Promise<{approved:number}>}
 */
async function getCounts(courseId) {
  const approved = await Enrollment.countDocuments({ courseId, status: "approved" });
  return { approved };
}

/**
 * POST /api/enrollments
 * Enroll in a course.
 * - Students: default to "pending"; if capacity reached → "waitlisted".
 * - Staff (admin/teacher): may enroll any user (body.userId) and go straight to "approved".
 * Body:
 *   {
 *     courseId: string,         // required
 *     userId?: string (staff)   // optional; otherwise the caller is used
 *   }
 */
router.post("/", authenticate, async (req, res) => {
  try {
    const { courseId, userId: bodyUserId } = req.body;
    if (!courseId) return res.status(400).json({ error: "courseId required" });

    const me = uid(req);
    if (!me) return res.status(401).json({ error: "Unauthorized" });

    const isStaff = ["admin", "teacher"].includes(req.user.role);
    const userId = isStaff && bodyUserId ? bodyUserId : me;

    const course = await Course.findById(courseId).lean();
    if (!course) return res.status(404).json({ error: "Course not found" });

    // ------------------------------------------------------------
    // Decide initial status by capacity + role
    // Students: "pending" (approval required). If capacity full → "waitlisted".
    // Staff: always "approved".
    // ------------------------------------------------------------
    let status = "pending"; // default for students

    if (typeof course.capacity === "number") {
      const { approved } = await getCounts(courseId);
      if (approved >= course.capacity) {
        status = "waitlisted"; // class is full
      }
    }

    if (isStaff) {
      status = "approved"; // staff-created enrollments auto-approved
    }

    // IMPORTANT: do not set approvedAt here (only when explicitly approved)
    const doc = await Enrollment.findOneAndUpdate(
      { courseId, userId },
      { $setOnInsert: { status, createdBy: me } }, // idempotent enroll
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({ ok: true, enrollment: doc });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * DELETE /api/enrollments/:id
 * Unenroll / remove an enrollment.
 * - Allowed for the enrollment owner or staff.
 */
router.delete("/:id", authenticate, async (req, res) => {
  try {
    const me = uid(req);
    if (!me) return res.status(401).json({ error: "Unauthorized" });

    const enr = await Enrollment.findById(req.params.id);
    if (!enr) return res.status(404).json({ error: "Not found" });

    const canManage = ["admin", "teacher"].includes(req.user.role);
    if (!canManage && String(enr.userId) !== me) {
      return res.status(403).json({ error: "Forbidden" });
    }

    await enr.deleteOne();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

/**
 * GET /api/enrollments/my
 * Fetch the authenticated user's enrollments (with course basics).
 */
router.get("/my", authenticate, async (req, res) => {
  const me = uid(req);
  if (!me) return res.status(401).json({ error: "Unauthorized" });

  const list = await Enrollment.find({ userId: me })
    .populate("courseId", "title description capacity")
    .lean();

  res.json({ ok: true, enrollments: list });
});

/**
 * GET /api/enrollments/roster/:courseId
 * Roster for a course (staff only).
 * Returns list of enrollments with populated user basics (name/email).
 */
router.get("/roster/:courseId", authenticate, async (req, res) => {
  if (!["admin", "teacher"].includes(req.user.role))
    return res.status(403).json({ error: "Forbidden" });

  const list = await Enrollment.find({ courseId: req.params.courseId })
    .populate("userId", "name email")
    .lean();

  res.json({ ok: true, roster: list });
});

/**
 * PATCH /api/enrollments/:id
 * Update enrollment status (staff only).
 * Body:
 *   { status: "approved" | "rejected" | "waitlisted" | "pending" }
 *
 * Side effects:
 *   - If status becomes "approved" → set approvedAt = now.
 *   - Otherwise → unset approvedAt.
 */
router.patch("/:id", authenticate, async (req, res) => {
  if (!["admin", "teacher"].includes(req.user.role))
    return res.status(403).json({ error: "Forbidden" });

  const { status } = req.body;
  if (!["approved", "rejected", "waitlisted", "pending"].includes(status))
    return res.status(400).json({ error: "Invalid status" });

  const update = { $set: { status } };
  if (status === "approved") {
    update.$set.approvedAt = new Date();
  } else {
    update.$unset = { approvedAt: "" };
  }

  const enr = await Enrollment.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!enr) return res.status(404).json({ error: "Not found" });

  res.json({ ok: true, enrollment: enr });
});

/**
 * GET /api/enrollments/count
 * Counts per course (approved only).
 * Query:
 *   ?courseIds=ID,ID,ID
 *
 * Returns:
 *   {
 *     counts: {
 *       "<courseId>": { approved: number }
 *     }
 *   }
 *
 * Notes:
 *   - If courseIds is omitted/empty, counts across all courses are aggregated,
 *     but the UI typically passes specific IDs. We still zero-fill only
 *     requested ids for deterministic shape when provided.
 */
router.get("/count", authenticate, async (req, res) => {
  try {
    const raw = String(req.query.courseIds || "").trim();
    const ids = raw ? raw.split(",").map((s) => s.trim()).filter(Boolean) : [];

    // Convert valid ids to ObjectId for the aggregation match
    const objIds = ids
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const match = { status: "approved" };
    if (objIds.length) match.courseId = { $in: objIds };

    const agg = await Enrollment.aggregate([
      { $match: match },
      { $group: { _id: "$courseId", approved: { $sum: 1 } } },
    ]);

    // Build deterministic response map
    const counts = {};
    // zero-fill for requested ids
    for (const id of ids) counts[id] = { approved: 0 };
    // overwrite with real counts
    for (const row of agg) {
      counts[String(row._id)] = { approved: row.approved };
    }

    res.json({ counts });
  } catch (e) {
    console.error("GET /enrollments/count error:", e);
    res.status(500).json({ error: "Failed to compute counts" });
  }
});

module.exports = router;
