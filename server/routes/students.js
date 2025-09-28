// server/routes/students.js

/**
 * Teacher ↔ Student Links
 * ------------------------------------------------------------
 * Purpose:
 *   - Let teachers (and admins) manage their student list, including:
 *       * List students linked to a teacher
 *       * Add/Invite a student by email (optionally create a new user)
 *       * Update a per-student note for the teacher
 *       * Remove the teacher↔student link
 *
 * AuthZ:
 *   - GET/POST/PUT/DELETE → teacher or admin
 *   - For teachers, teacherId is forced to req.user.id (cannot manage others)
 *   - Admins may act on behalf of any teacher via teacherId in query/body
 *
 * Notes / Caveats:
 *   - Adding a new student creates a user with role="student" and a default
 *     password "changeme". Consider switching to an invite email with a
 *     set-password link instead of storing a default.
 *   - Upserting TeacherStudent ensures idempotent linking (no duplicates).
 *   - No pagination here; add limit/skip if the list may grow large.
 */

const express = require("express");
const bcrypt = require("bcryptjs");
const { authenticate, authorize } = require("../middleware/auth");
const User = require("../models/User");
const TeacherStudent = require("../models/TeacherStudent");

const router = express.Router();

/**
 * GET /api/students
 * List students linked to a teacher.
 * - Teacher: lists own students
 * - Admin:   must pass ?teacherId=...
 */
router.get("/", authenticate, authorize("teacher", "admin"), async (req, res) => {
  const qTeacher = req.user.role === "teacher" ? req.user.id : req.query.teacherId;
  if (!qTeacher) return res.status(400).json({ error: "teacherId required" });

  const items = await TeacherStudent.find({ teacherId: qTeacher })
    .populate("studentId", "name email")
    .lean();

  res.json(items);
});

/**
 * POST /api/students
 * Add an existing student by email OR create a new student, then link.
 * Body:
 *   - email (required)
 *   - name  (required if creating a new user)
 *   - password? (defaults to "changeme" for new users)  // consider invite flow
 *   - note?       (stored on the TeacherStudent link)
 *   - teacherId?  (admin-only; teachers use their own id)
 */
router.post("/", authenticate, authorize("teacher", "admin"), async (req, res) => {
  const teacherId = req.user.role === "teacher" ? req.user.id : req.body.teacherId;
  const { email, name, password = "changeme", note = "" } = req.body || {};
  if (!teacherId || !email) {
    return res.status(400).json({ error: "teacherId and email required" });
  }

  // Find (or create) the student user
  let student = await User.findOne({ email });
  if (!student) {
    if (!name) return res.status(400).json({ error: "name required for new student" });
    const hashed = await bcrypt.hash(password, 10);
    student = await User.create({ name, email, password: hashed, role: "student" });
  }

  // Link teacher ↔ student (idempotent via upsert)
  const link = await TeacherStudent.findOneAndUpdate(
    { teacherId, studentId: student._id },
    { $setOnInsert: { note } },
    { new: true, upsert: true }
  );

  res.json({ ok: true, student, link });
});

/**
 * PUT /api/students/:studentId
 * Update the note on a teacher↔student link.
 * Body:
 *   - note? (string)
 * Admin may specify teacherId in body; teachers use their own id.
 */
router.put("/:studentId", authenticate, authorize("teacher", "admin"), async (req, res) => {
  const teacherId = req.user.role === "teacher" ? req.user.id : req.body.teacherId;
  const studentId = req.params.studentId;
  const { note = "" } = req.body || {};

  await TeacherStudent.findOneAndUpdate({ teacherId, studentId }, { note });
  res.json({ ok: true });
});

/**
 * DELETE /api/students/:studentId
 * Remove the teacher↔student link.
 * Admin may pass ?teacherId=...; teachers act on their own id.
 */
router.delete("/:studentId", authenticate, authorize("teacher", "admin"), async (req, res) => {
  const teacherId = req.user.role === "teacher" ? req.user.id : req.query.teacherId;
  const studentId = req.params.studentId;

  await TeacherStudent.findOneAndDelete({ teacherId, studentId });
  res.json({ ok: true });
});

module.exports = router;
