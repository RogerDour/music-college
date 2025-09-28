// server/routes/users.js

/**
 * Users Routes (organized & deduplicated)
 * ------------------------------------------------------------
 * Purpose:
 *   - Authenticated users:
 *       * Minimal public profile
 *       * List teachers (for dropdowns/autocomplete)
 *       * List students (role-aware)
 *   - Admin:
 *       * Full user management (list/create/update/role/status/delete)
 *
 * Notes:
 *   - /students is ABOVE the admin guard so teachers can load their own students.
 *   - Make sure the User model hides password by default where appropriate
 *     (we select("-password") on admin views and sanitize via safeUser()).
 */

const express = require("express");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const { authenticate, authorize } = require("../middleware/auth");
const User = require("../models/User");

// Relations for teacher↔student context (used by /students route)
const Lesson = require("../models/Lesson");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment");

const router = express.Router();

const VALID_ROLES = ["student", "teacher", "admin"];
const toId = (v) =>
  (mongoose.Types.ObjectId.isValid(String(v))
    ? new mongoose.Types.ObjectId(String(v))
    : null);

/** Build a case-insensitive name/email $or filter when q is provided. */
const textSearch = (q) =>
  (q = (q || "").trim())
    ? { $or: [{ name: { $regex: q, $options: "i" } }, { email: { $regex: q, $options: "i" } }] }
    : {};

/** Strip password from a doc or plain object. */
const safeUser = (u) => {
  if (!u) return u;
  const obj = u.toObject ? u.toObject() : u;
  const { password, ...rest } = obj;
  return rest;
};

// ---------------------------------------------------------------------------
// Authenticated (read-only)
// ---------------------------------------------------------------------------

/**
 * GET /api/users/public/:id
 * Minimal public profile for an authenticated viewer.
 * Fields: _id, name, email, role, avatar
 */
router.get("/public/:id", authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select("_id name email role avatar")
      .lean();
    if (!user) return res.status(404).json({ error: "Not found" });
    res.json(user);
  } catch (e) {
    res.status(500).json({ error: "Failed to load user" });
  }
});

/**
 * GET /api/users/teachers?q=
 * List teachers for selection/autocomplete (max 200).
 */
router.get("/teachers", authenticate, async (req, res) => {
  try {
    const rows = await User.find({ role: "teacher", ...textSearch(req.query.q) })
      .select("_id name email avatar role")
      .limit(200)
      .lean();
    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/users/students?q=
 * Role-aware students listing:
 *   - Admin  → all students (optional search)
 *   - Teacher→ only students who either:
 *       * had a lesson with them (Lesson.studentId where teacherId = me)
 *       * OR are approved in a course they teach (Enrollment.userId with courseId taught by them)
 */
router.get("/students", authenticate, async (req, res) => {
  try {
    const role = req.user.role;
    if (role !== "admin" && role !== "teacher") {
      return res.status(403).json({ error: "forbidden" });
    }

    if (role === "admin") {
      const rows = await User.find({ role: "student", ...textSearch(req.query.q) })
        .select("_id name email avatar role")
        .limit(500)
        .lean();
      return res.json(rows);
    }

    // Teacher scope
    const teacherId = toId(req.user.id);

    // Students from lessons with this teacher
    const fromLessons = await Lesson.distinct("studentId", {
      teacherId,
      studentId: { $ne: null },
    });

    // Students from approved enrollments in this teacher's courses
    const teacherCourseIds = await Course.distinct("_id", { teacherId });
    let fromEnrollments = [];
    if (teacherCourseIds.length) {
      fromEnrollments = await Enrollment.distinct("userId", {
        courseId: { $in: teacherCourseIds },
        status: "approved",
      });
    }

    // Unique list
    const allowed = [...new Set([...fromLessons, ...fromEnrollments])].filter(Boolean);
    if (!allowed.length) return res.json([]);

    const rows = await User.find({
      _id: { $in: allowed },
      role: "student",
      ...textSearch(req.query.q),
    })
      .select("_id name email avatar role")
      .limit(500)
      .lean();

    res.json(rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ---------------------------------------------------------------------------
// Admin-only below this line
// ---------------------------------------------------------------------------
router.use(authenticate, authorize("admin"));

/**
 * GET /api/users?q=&role=&active=
 * Admin list users with optional filters.
 * - role in ["student","teacher","admin"]
 * - active=true|false
 */
router.get("/", async (req, res) => {
  try {
    const filter = { ...textSearch(req.query.q) };
    if (req.query.role && VALID_ROLES.includes(req.query.role)) filter.role = req.query.role;
    if (typeof req.query.active !== "undefined") {
      filter.active = String(req.query.active) === "true";
    }

    const users = await User.find(filter).select("-password");
    res.json(users);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/users
 * Admin create a user.
 * Body: { name, email, password, role="student" }
 */
router.post("/", async (req, res) => {
  try {
    const { name, email, password, role = "student" } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email, and password are required" });
    }
    if (!VALID_ROLES.includes(role)) {
      return res.status(400).json({ error: "Invalid role" });
    }

    const existing = await User.findOne({ email });
    if (existing) return res.status(409).json({ error: "User already exists" });

    const hashed = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashed, role, active: true });
    res.status(201).json(safeUser(user));
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * PATCH /api/users/:id/role
 * Admin change a user's role.
 * Guard: admin cannot demote themselves to non-admin.
 */
router.patch("/:id/role", async (req, res) => {
  try {
    const { role } = req.body || {};
    if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: "Invalid role" });

    if (String(req.user.id) === String(req.params.id) && role !== "admin") {
      return res.status(400).json({ error: "You cannot change your own role to non-admin" });
    }

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { role },
      { new: true, runValidators: true }
    );
    if (!updated) return res.status(404).json({ error: "User not found" });
    res.json(safeUser(updated));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * PATCH /api/users/:id
 * Admin patch basic fields (name, email).
 */
router.patch("/:id", async (req, res) => {
  try {
    const { name, email } = req.body || {};
    if (!name && !email) return res.status(400).json({ error: "Nothing to update" });

    const updates = {};
    if (typeof name !== "undefined") updates.name = name;
    if (typeof email !== "undefined") updates.email = email;

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("-password");

    if (!updated) return res.status(404).json({ error: "User not found" });
    res.json(safeUser(updated));
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({ error: "Email already in use" });
    }
    res.status(500).json({ error: error.message });
  }
});

/**
 * PATCH /api/users/:id/status
 * Admin toggle active flag.
 * Guard: admin cannot deactivate their own account.
 */
router.patch("/:id/status", async (req, res) => {
  try {
    const { active } = req.body || {};
    if (typeof active !== "boolean") {
      return res.status(400).json({ error: "active(boolean) is required" });
    }
    if (String(req.user.id) === String(req.params.id) && active === false) {
      return res.status(400).json({ error: "You cannot deactivate your own account" });
    }

    const updated = await User.findByIdAndUpdate(
      req.params.id,
      { $set: { active } },
      { new: true, runValidators: true }
    ).select("-password");

    if (!updated) return res.status(404).json({ error: "User not found" });
    res.json(safeUser(updated));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * DELETE /api/users/:id
 * Admin delete a user.
 * Guard: admin cannot delete their own account.
 */
router.delete("/:id", async (req, res) => {
  try {
    if (String(req.user.id) === String(req.params.id)) {
      return res.status(400).json({ error: "You cannot delete your own account" });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json({ message: "User deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
