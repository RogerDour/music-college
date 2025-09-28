// server/routes/tasks.js

/**
 * Tasks & Submissions Routes
 * ------------------------------------------------------------
 * Purpose:
 *   - Teachers/Admins create course tasks (assignments)
 *   - Students upload a single file as a submission
 *   - Teachers/Admins review and update submission status
 *   - Everyone (auth'd) can list tasks for a course; submissions are role-gated
 *
 * Endpoints:
 *   POST   /api/tasks                                → teacher/admin   (create task)
 *   GET    /api/tasks?courseId=...                   → teacher/admin/student (list tasks; optional filter)
 *   POST   /api/tasks/:taskId/submit                 → student/admin   (upload one file)
 *   POST   /api/tasks/:taskId/submissions/:id/status → teacher/admin   (update submission status)
 *   GET    /api/tasks/:taskId/submissions            → teacher/admin/student (list submissions for a task)
 *
 * Notes:
 *   - Files stored under /uploads/submissions (10MB limit here). Adjust as needed.
 *   - No course-membership check is performed here; if you need to restrict read/write
 *     by enrollments, add guards similar to materials/messages routes.
 *   - Status values are not validated here; consider enum validation on the model.
 */

const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { authenticate, authorize } = require("../middleware/auth");
const Task = require("../models/Task");
const Submission = require("../models/TaskSubmission");

const router = express.Router();

/**
 * POST /api/tasks
 * Create a task (assignment) for a course.
 * Body: { courseId, title, description?, dueAt? }
 * Auth: teacher | admin
 */
router.post("/", authenticate, authorize("teacher", "admin"), async (req, res) => {
  const { courseId, title, description = "", dueAt } = req.body || {};
  if (!courseId || !title) {
    return res.status(400).json({ error: "courseId and title required" });
  }

  const doc = await Task.create({
    courseId,
    teacherId: req.user.id,
    title,
    description,
    dueAt,
  });

  res.json(doc);
});

/**
 * GET /api/tasks?courseId=...
 * List tasks (optionally filter by course).
 * Auth: any authenticated user
 *
 * Note: If you need to restrict visibility to enrolled students/owner teachers,
 * add a membership check here similar to materials/messages.
 */
router.get("/", authenticate, async (req, res) => {
  const { courseId } = req.query;
  const q = courseId ? { courseId } : {};
  const items = await Task.find(q).sort({ createdAt: -1 }).lean();
  res.json(items);
});

// -----------------------------------------------------------------------------
// File uploads (submissions)
// -----------------------------------------------------------------------------

// Directory for submission files
const subDir = path.join(process.cwd(), "uploads", "submissions");
fs.mkdirSync(subDir, { recursive: true });

// Multer storage: time-based name + random suffix, preserve original extension
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, subDir),
  filename: (_, file, cb) =>
    cb(
      null,
      Date.now() + "-" + Math.round(Math.random() * 1e9) + path.extname(file.originalname)
    ),
});

// Basic MIME allowlist; adjust per policy
const fileFilter = (_, file, cb) =>
  cb(null, /octet-stream|pdf|zip|msword|officedocument|image/.test(file.mimetype));

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter,
});

/**
 * POST /api/tasks/:taskId/submit
 * Upload a submission file for a task.
 * Multipart/form-data: field "file" (single)
 * Auth: student | admin
 *
 * Response: the created Submission doc
 */
router.post(
  "/:taskId/submit",
  authenticate,
  authorize("student", "admin"),
  upload.single("file"),
  async (req, res) => {
    const { taskId } = req.params;
    if (!req.file) return res.status(400).json({ error: "No file" });

    const sub = await Submission.create({
      taskId,
      studentId: req.user.id,
      filename: req.file.filename,
      originalName: req.file.originalname,
      mimetype: req.file.mimetype,
      size: req.file.size,
      url: `/uploads/submissions/${req.file.filename}`,
    });

    res.json(sub);
  }
);

/**
 * POST /api/tasks/:taskId/submissions/:id/status
 * Update a submission's status (e.g., "submitted" → "reviewed"/"graded").
 * Body: { status }
 * Auth: teacher | admin
 *
 * Note: No enum validation here; ensure the model enforces allowed statuses or add checks.
 */
router.post(
  "/:taskId/submissions/:id/status",
  authenticate,
  authorize("teacher", "admin"),
  async (req, res) => {
    const { id } = req.params;
    const { status } = req.body || {};
    await Submission.findByIdAndUpdate(id, { status });
    res.json({ ok: true });
  }
);

/**
 * GET /api/tasks/:taskId/submissions
 * List submissions for a task (newest first).
 * Auth: any authenticated user (consider restricting to course members)
 */
router.get("/:taskId/submissions", authenticate, async (req, res) => {
  const { taskId } = req.params;
  const items = await Submission.find({ taskId })
    .populate("studentId", "name email")
    .sort({ createdAt: -1 })
    .lean();

  res.json(items);
});

module.exports = router;
