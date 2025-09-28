// server/routes/upload.js

/**
 * Upload Routes
 * ------------------------------------------------------------
 * Purpose:
 *   - Let authenticated users upload:
 *       * their avatar
 *       * a course cover image (teacher owner or admin)
 *
 * Storage:
 *   - Avatars → /uploads/avatars
 *   - Course covers → /uploads/course_covers
 *   - Filenames: timestamp-prefixed, spaces replaced with underscores
 *
 * AuthZ:
 *   - POST /avatar                 → authenticated user (updates own profile)
 *   - POST /course-cover/:courseId → teacher (must own course) or admin
 *
 * Notes:
 *   - Uses a single Multer diskStorage; destination chosen per-route by setting
 *     `req._uploadDir` in a small middleware before the multer handler.
 *   - Responses return `{ ok: true, path }` (relative path for client use).
 *   - Consider adding file type/size limits and a deletion flow if needed.
 */

const express = require("express");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const { authenticate } = require("../middleware/auth");
const User = require("../models/User");
const Course = require("../models/Course");

const router = express.Router();

// -----------------------------------------------------------------------------
// Directories
// -----------------------------------------------------------------------------
const AVATAR_DIR = path.join(process.cwd(), "uploads", "avatars");
const COURSE_DIR = path.join(process.cwd(), "uploads", "course_covers");
fs.mkdirSync(AVATAR_DIR, { recursive: true });
fs.mkdirSync(COURSE_DIR, { recursive: true });

// -----------------------------------------------------------------------------
// Multer storage (destination selected per-route via req._uploadDir)
// -----------------------------------------------------------------------------
const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    cb(null, req._uploadDir || AVATAR_DIR);
  },
  filename: (_req, file, cb) => {
    cb(null, Date.now() + "-" + file.originalname.replace(/\s+/g, "_"));
  },
});

// NOTE: no fileFilter/limits here; add if you want to restrict MIME/size.
const upload = multer({ storage });

// -----------------------------------------------------------------------------
// POST /api/upload/avatar
// Upload and set the current user's avatar.
// Form field: "file" (single)
// -----------------------------------------------------------------------------
router.post(
  "/avatar",
  authenticate,
  (req, _res, next) => {
    req._uploadDir = AVATAR_DIR;
    next();
  },
  upload.single("file"),
  async (req, res) => {
    const rel = `/uploads/avatars/${req.file.filename}`;
    await User.findByIdAndUpdate(req.user.id, { $set: { avatar: rel } });
    res.json({ ok: true, path: rel });
  }
);

// -----------------------------------------------------------------------------
// POST /api/upload/course-cover/:courseId
// Upload and set a course cover image.
// Only the course's teacher (owner) or an admin may update.
// Form field: "file" (single)
// -----------------------------------------------------------------------------
router.post(
  "/course-cover/:courseId",
  authenticate,
  // Access check middleware before multer runs (so we don't write unauthorized files)
  async (req, res, next) => {
    try {
      const { courseId } = req.params;
      const filter =
        req.user.role === "teacher"
          ? { _id: courseId, teacherId: req.user.id }
          : { _id: courseId };

      const course = await Course.findOne(filter).select("_id");
      if (!course) {
        return res.status(404).json({ error: "course_not_found_or_forbidden" });
      }

      req._uploadDir = COURSE_DIR;
      next();
    } catch (e) {
      return res.status(400).json({ error: "bad_request" });
    }
  },
  upload.single("file"),
  async (req, res) => {
    const rel = `/uploads/course_covers/${req.file.filename}`;
    await Course.findByIdAndUpdate(req.params.courseId, { $set: { coverUrl: rel } });
    res.json({ ok: true, path: rel });
  }
);

module.exports = router;
