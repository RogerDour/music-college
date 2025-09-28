// server/routes/materials.js

// -----------------------------------------------------------------------------
// Course Materials Routes
// -----------------------------------------------------------------------------
//
// Purpose:
//   Manage course learning materials (files + metadata). Teachers (owners) and
//   admins can create/update/delete. Viewing/downloading is allowed for:
//   - Admins
//   - The course's teacher (owner)
//   - Students with an APPROVED enrollment in that course
//
// Security notes:
//   - We require ?courseId=... for list/folders so we can check access.
//   - Downloads perform a fresh permission check by resolving the material's courseId.
//   - Files are stored on disk under /uploads/materials (10MB limit here).
//
// Endpoints:
//   POST    /api/materials                      → (teacher owner, admin) upload one file
//   GET     /api/materials?courseId=...        → (admin/owner/approved student) list
//   GET     /api/materials/folders?courseId=...→ (admin/owner/approved student) folders list
//   PUT     /api/materials/:id                  → (teacher owner, admin) update metadata
//   DELETE  /api/materials/:id                  → (teacher owner, admin) delete (and try to unlink file)
//   GET     /api/materials/:id/download         → (admin/owner/approved student) download
//
// -----------------------------------------------------------------------------

const express = require("express");
const path = require("path");
const fs = require("fs");
const multer = require("multer");
const { authenticate, authorize } = require("../middleware/auth");
const Material = require("../models/Material");
const Course = require("../models/Course");
const Enrollment = require("../models/Enrollment"); // adjust if named differently

const router = express.Router();

// -----------------------------------------------------------------------------
// Upload dir + Multer setup
// -----------------------------------------------------------------------------

// Store files under <repo>/uploads/materials
const DIR = path.join(process.cwd(), "uploads", "materials");
fs.mkdirSync(DIR, { recursive: true });

// Disk storage: timestamp + sanitized original name
const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, DIR),
  filename: (_, file, cb) =>
    cb(null, Date.now() + "-" + file.originalname.replace(/\s+/g, "_")),
});

// Optional: basic MIME filter + 10MB size limit
const fileFilter = (_, file, cb) => {
  // Allow common doc/image/zip types; adjust to your policy
  const ok = /pdf|zip|octet-stream|image|msword|officedocument/.test(file.mimetype);
  cb(null, ok);
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 10 * 1024 * 1024 },
});

// -----------------------------------------------------------------------------
// Helpers: permission checks
// -----------------------------------------------------------------------------

/**
 * Can this user MANAGE (create/update/delete) materials for the course?
 * - Admin: yes
 * - Teacher: yes only if they own the course
 * @param {{ user: {id:string, role:string}, courseId: string }} args
 * @returns {Promise<boolean>}
 */
async function canManageCourseMaterials({ user, courseId }) {
  if (!courseId) return false;
  if (user.role === "admin") return true;

  const course = await Course.findById(courseId).select("_id teacherId").lean();
  if (!course) return false;

  return user.role === "teacher" && String(course.teacherId) === String(user.id);
}

/**
 * Can this user VIEW (list/download) materials for the course?
 * - Admin: yes
 * - Teacher: yes if owner of the course
 * - Student: yes if they have an APPROVED enrollment for that course
 * @param {{ user: {id:string, role:string}, courseId: string }} args
 * @returns {Promise<boolean>}
 */
async function canViewCourseMaterials({ user, courseId }) {
  if (!courseId) return false;
  if (user.role === "admin") return true;

  const course = await Course.findById(courseId).select("_id teacherId").lean();
  if (!course) return false;

  // Course teacher may view
  if (user.role === "teacher" && String(course.teacherId) === String(user.id)) {
    return true;
  }

  // Students: require approved enrollment
  if (user.role === "student") {
    const approved = await Enrollment.findOne({
      userId: user.id,
      courseId: course._id,
      status: "approved",
    })
      .select("_id")
      .lean();

    return !!approved;
  }

  return false;
}

// -----------------------------------------------------------------------------
// POST /api/materials
// Upload a new material (teacher owner OR admin).
// Body fields (multipart/form-data):
//   - file    (required) → single file under field name "file"
//   - courseId(required) → course this material belongs to
//   - title   (required) → display title
//   - notes?  (optional) → short description
//   - folder? (optional) → logical folder/tag for grouping
// -----------------------------------------------------------------------------
router.post(
  "/",
  authenticate,
  authorize("teacher", "admin"),
  upload.single("file"),
  async (req, res) => {
    try {
      const { courseId, title, notes = "", folder = "" } = req.body || {};
      if (!courseId || !title || !req.file) {
        return res
          .status(400)
          .json({ error: "courseId, title and file are required" });
      }

      // Ownership check (admin passes)
      const ok = await canManageCourseMaterials({ user: req.user, courseId });
      if (!ok) return res.status(403).json({ error: "forbidden" });

      // Build relative URL for static serving if applicable
      const rel = `/uploads/materials/${req.file.filename}`;
      const doc = await Material.create({
        courseId,
        uploaderId: req.user.id,
        title: String(title).trim(),
        notes: String(notes || ""),
        folder: String(folder || "").trim(),
        filename: req.file.filename,
        originalName: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
        url: rel,
      });

      res.json(doc);
    } catch (e) {
      console.error("POST /materials error:", e);
      res.status(500).json({ error: "create_failed" });
    }
  }
);

// -----------------------------------------------------------------------------
// GET /api/materials
// List materials (admin, course teacher, or approved student).
// Query:
//   ?courseId=... (required)
//   &folder=...   (optional exact match)
//   &q=...        (optional substring match on title, case-insensitive)
// -----------------------------------------------------------------------------
router.get("/", authenticate, async (req, res) => {
  try {
    const { courseId, folder = "", q = "" } = req.query || {};
    if (!courseId) {
      // Require courseId so we can enforce permissions
      return res.status(400).json({ error: "courseId required" });
    }

    // Permission gate
    const allowed = await canViewCourseMaterials({ user: req.user, courseId });
    if (!allowed) return res.status(403).json({ error: "forbidden" });

    // Build query
    const filter = { courseId };
    if (folder) filter.folder = folder;
    if (q) filter.title = { $regex: q, $options: "i" };

    const items = await Material.find(filter)
      .sort({ folder: 1, createdAt: -1 }) // folders first, newest at top
      .lean();

    res.json(items);
  } catch (e) {
    console.error("GET /materials error:", e);
    res.status(500).json({ error: "list_failed" });
  }
});

// -----------------------------------------------------------------------------
// GET /api/materials/folders
// List distinct folders/tags for a course (admin, owner, approved student).
// Query:
//   ?courseId=... (required)
// -----------------------------------------------------------------------------
router.get("/folders", authenticate, async (req, res) => {
  try {
    const { courseId } = req.query || {};
    if (!courseId) return res.json([]);

    const allowed = await canViewCourseMaterials({ user: req.user, courseId });
    if (!allowed) return res.status(403).json({ error: "forbidden" });

    const folders = await Material.distinct("folder", {
      courseId,
      folder: { $ne: "" },
    });

    // Case-insensitive, natural string order
    folders.sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" })
    );

    res.json(folders);
  } catch (e) {
    console.error("GET /materials/folders error:", e);
    res.status(500).json({ error: "folders_failed" });
  }
});

// -----------------------------------------------------------------------------
// PUT /api/materials/:id
// Update metadata (teacher owner OR admin).
// Body: { title?, notes?, folder? }
// -----------------------------------------------------------------------------
router.put("/:id", authenticate, authorize("teacher", "admin"), async (req, res) => {
  try {
    const mat = await Material.findById(req.params.id).lean();
    if (!mat) return res.status(404).json({ error: "not_found" });

    // Ownership check (admin passes)
    const ok = await canManageCourseMaterials({
      user: req.user,
      courseId: mat.courseId,
    });
    if (!ok) return res.status(403).json({ error: "forbidden" });

    const { title, notes, folder } = req.body || {};
    const update = {};
    if (title !== undefined) update.title = String(title).trim();
    if (notes !== undefined) update.notes = String(notes);
    if (folder !== undefined) update.folder = String(folder).trim();

    const doc = await Material.findByIdAndUpdate(req.params.id, update, { new: true });
    res.json(doc);
  } catch (e) {
    console.error("PUT /materials/:id error:", e);
    res.status(500).json({ error: "update_failed" });
  }
});

// -----------------------------------------------------------------------------
// DELETE /api/materials/:id
// Delete material (teacher owner OR admin). Also best-effort unlink of the file.
// -----------------------------------------------------------------------------
router.delete("/:id", authenticate, authorize("teacher", "admin"), async (req, res) => {
  try {
    const mat = await Material.findById(req.params.id);
    if (!mat) return res.status(404).json({ error: "not_found" });

    // Ownership check (admin passes)
    const ok = await canManageCourseMaterials({
      user: req.user,
      courseId: mat.courseId,
    });
    if (!ok) return res.status(403).json({ error: "forbidden" });

    await mat.deleteOne();

    // Best-effort file removal (ignore if missing)
    if (mat.filename) {
      const abs = path.join(DIR, mat.filename);
      fs.promises.unlink(abs).catch(() => {});
    }

    res.json({ ok: true });
  } catch (e) {
    console.error("DELETE /materials/:id error:", e);
    res.status(500).json({ error: "delete_failed" });
  }
});

// -----------------------------------------------------------------------------
// GET /api/materials/:id/download
// Download a material (admin, owner, or approved student).
// -----------------------------------------------------------------------------
router.get("/:id/download", authenticate, async (req, res) => {
  try {
    const mat = await Material.findById(req.params.id).lean();
    if (!mat) return res.status(404).send("Not found");

    // Permission gate based on the material's course
    const allowed = await canViewCourseMaterials({
      user: req.user,
      courseId: mat.courseId,
    });
    if (!allowed) return res.status(403).send("forbidden");

    const abs = path.join(DIR, mat.filename || "");
    if (!fs.existsSync(abs)) return res.status(404).send("file_missing");

    // Use originalName for client-friendly filename (fallbacks included)
    res.download(abs, mat.originalName || mat.title || "material");
  } catch (e) {
    console.error("GET /materials/:id/download error:", e);
    res.status(500).send("download_failed");
  }
});

module.exports = router;
