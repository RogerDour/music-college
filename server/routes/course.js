// server/routes/course.js

/**
 * Course Routes
 * ------------------------------------------------------------
 * Purpose:
 *   CRUD endpoints for courses. Teachers can create/edit/delete
 *   only their own courses; admins can manage all courses.
 *
 * AuthZ rules:
 *   - GET /api/courses, GET /api/courses/:id → public in this file (no auth)
 *     (Adjust if you want to require login.)
 *   - POST /api/courses → teacher, admin
 *   - PUT  /api/courses/:id → teacher (own), admin (any)
 *   - DELETE /api/courses/:id → teacher (own), admin (any)
 *
 * Data shape (Course model, simplified):
 *   {
 *     title: string,
 *     instrument: string,
 *     capacity: number|null,
 *     teacherId: ObjectId -> User,
 *     description?: string,
 *     coverUrl?: string,
 *     createdAt, updatedAt (if timestamps enabled)
 *   }
 *
 * Response notes:
 *   - List/Update responses include both:
 *       * teacher: populated object {_id,name,email} | null
 *       * teacherId: string|null  (always string when present)
 *     This makes the shape consistent for clients.
 */

const express = require("express");
const router = express.Router();
const Course = require("../models/Course");
const { authenticate, authorize } = require("../middleware/auth");

// ---------------------------------------------------------------------
// GET /api/courses
// Public list of courses, with lightweight teacher info populated.
// Returns normalized fields: `teacher` (object|null) and `teacherId` (string|null).
// ---------------------------------------------------------------------
router.get("/", async (req, res) => {
  try {
    const docs = await Course.find()
      .select("title instrument teacherId capacity description coverUrl createdAt updatedAt")
      .populate({ path: "teacherId", select: "name email" })
      .lean();

    // Normalize shape for clients
    const courses = docs.map((c) => {
      const teacherObj =
        c.teacherId && typeof c.teacherId === "object" ? c.teacherId : null;
      const teacherId =
        c.teacherId ? String(c.teacherId._id || c.teacherId) : null;

      return {
        ...c,
        teacher: teacherObj,   // populated {_id, name, email} or null
        teacherId,             // always a string (or null)
      };
    });

    res.json(courses);
  } catch (e) {
    console.error("GET /courses failed:", e);
    res.status(500).json({ error: "Failed to fetch courses" });
  }
});

// ---------------------------------------------------------------------
// GET /api/courses/:id
// Fetch a single course by id (public in this file).
// ---------------------------------------------------------------------
router.get("/:id", async (req, res) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) return res.status(404).json({ error: "Course not found" });
    res.json(course);
  } catch (e) {
    res.status(400).json({ error: "Failed to fetch course" });
  }
});

// ---------------------------------------------------------------------
// POST /api/courses
// Create new course (teacher/admin only).
// Teacher role → teacherId forced to req.user.id
// Admin role   → teacherId from body or fallback to req.user.id
// Body: { title, instrument, capacity?, teacherId?(admin only) }
// ---------------------------------------------------------------------
router.post("/", authenticate, authorize("teacher", "admin"), async (req, res) => {
  try {
    const body = req.body || {};
    const teacherId =
      req.user.role === "teacher"
        ? req.user.id
        : (body.teacherId || req.user.id); // admin may supply, else fallback

    const course = new Course({
      title: body.title,
      instrument: body.instrument,
      capacity: body.capacity ?? null,
      teacherId,
      // Optional fields supported by the model can also be set here:
      // description: body.description ?? "",
      // coverUrl: body.coverUrl ?? "",
    });

    await course.save();
    res.status(201).json(course);
  } catch (e) {
    res.status(400).json({ error: "Failed to create course" });
  }
});

// ---------------------------------------------------------------------
// PUT /api/courses/:id
// Update a course (teacher can edit only own; admin can edit any).
// Body: { title?, instrument?, capacity? (number|null/""),
//         description?, coverUrl?, teacherId?(admin only) }
// Notes:
//   - capacity: "" or null → stored as null; else Number()
//   - There is a small duplicate assignment block for description/coverUrl
//     kept intentionally to preserve existing behavior; safe to remove later.
// ---------------------------------------------------------------------
router.put("/:id", authenticate, authorize("teacher", "admin"), async (req, res) => {
  try {
    // Teacher can only update their own course; admin can update any
    const filter =
      req.user.role === "teacher"
        ? { _id: req.params.id, teacherId: req.user.id }
        : { _id: req.params.id };

    // Build update object from optional fields
    const up = {
      ...(req.body.title != null ? { title: req.body.title } : {}),
      ...(req.body.instrument != null ? { instrument: req.body.instrument } : {}),
      ...(req.body.description != null ? { description: String(req.body.description || "") } : {}),
      ...(req.body.coverUrl != null ? { coverUrl: String(req.body.coverUrl || "") } : {}),
    };

    // capacity handling: allow clearing to null
    if ("capacity" in req.body) {
      up.capacity =
        req.body.capacity === "" || req.body.capacity == null
          ? null
          : Number(req.body.capacity);
    }

    // ---- Redundant block (kept for behavior parity): ----------------
    // These two lines are effectively duplicates of the merge above.
    // You can remove them safely and rely on the earlier spread,
    // but leaving here avoids any accidental behavior change.
    if ("description" in req.body) up.description = req.body.description ?? "";
    if ("coverUrl" in req.body)   up.coverUrl   = req.body.coverUrl ?? "";
    // -----------------------------------------------------------------

    // Only admins may reassign the course owner (teacher)
    if (req.user.role === "admin" && req.body.teacherId) {
      up.teacherId = req.body.teacherId;
    }

    // Update and re-populate teacher basics to keep response shape consistent
    const course = await Course.findOneAndUpdate(filter, up, { new: true })
      .populate({ path: "teacherId", select: "name email" })
      .lean();

    if (!course) return res.status(404).json({ error: "Course not found" });

    // Normalize response to match GET /
    res.json({
      ...course,
      teacher:
        course.teacherId && typeof course.teacherId === "object"
          ? course.teacherId
          : null,
      teacherId:
        course.teacherId && typeof course.teacherId === "object"
          ? String(course.teacherId._id)
          : String(course.teacherId),
    });
  } catch (e) {
    res.status(400).json({ error: "Failed to update course" });
  }
});

// ---------------------------------------------------------------------
// DELETE /api/courses/:id
// Delete a course (teacher can delete only their own; admin can delete any).
// ---------------------------------------------------------------------
router.delete("/:id", authenticate, authorize("teacher", "admin"), async (req, res) => {
  try {
    const filter =
      req.user.role === "teacher"
        ? { _id: req.params.id, teacherId: req.user.id }
        : { _id: req.params.id };

    const result = await Course.findOneAndDelete(filter);
    if (!result) return res.status(404).json({ error: "Course not found" });

    res.json({ message: "Course deleted" });
  } catch (e) {
    res.status(400).json({ error: "Failed to delete course" });
  }
});

module.exports = router;
