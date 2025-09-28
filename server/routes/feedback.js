// server/routes/feedback.js

/**
 * Feedback Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Collect and query lesson feedback:
 *     - Students rate completed lessons (1–5) with optional comment
 *     - Check if the current user rated a specific lesson
 *     - Teacher rating summary (avg + count)
 *     - Admin list with rich filters + pagination
 *
 * AuthZ:
 *   - POST /api/feedback                    → authenticated student (of that lesson)
 *   - GET  /api/feedback/lesson/:id/mine    → authenticated (student)
 *   - GET  /api/feedback/teacher/:id/summary→ authenticated
 *   - GET  /api/feedback                    → admin only
 *
 * Data model assumptions:
 *   - Feedback: { lessonId, studentId, rating(1..5), comment, createdAt }
 *   - Lesson:   at least { _id, studentId, teacherId, status, date, courseId? }
 *
 * Notes:
 *   - Unique constraint is assumed on (lessonId, studentId) to prevent double rating.
 *   - Only lessons with status="completed" can be rated by their student.
 */

const express = require("express");
const mongoose = require("mongoose");
const { authenticate, authorize } = require("../middleware/auth");
const Lesson = require("../models/Lesson");
const Feedback = require("../models/Feedback");

const router = express.Router();

// ------------------------------------------------------------
// helpers
// ------------------------------------------------------------

/**
 * Try to convert to ObjectId; return null if invalid.
 * @param {unknown} v
 * @returns {mongoose.Types.ObjectId|null}
 */
const toId = (v) => {
  const s = String(v || "");
  return mongoose.Types.ObjectId.isValid(s) ? new mongoose.Types.ObjectId(s) : null;
};

/**
 * Coerce to number with default.
 * @param {unknown} v
 * @param {number} def
 * @returns {number}
 */
const num = (v, def) => (v === undefined ? def : Number(v));

/**
 * Parse YYYY-MM-DD into a UTC Date at 00:00:00.000.
 * Returns null if invalid.
 * @param {string} s
 * @returns {Date|null}
 */
const parseYmd = (s) => {
  if (!s) return null;
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
};

// ------------------------------------------------------------
// POST /api/feedback
// Create feedback for a completed lesson by its student.
// Body: { lessonId, rating (1..5), comment? }
// ------------------------------------------------------------
router.post("/", authenticate, async (req, res) => {
  try {
    const { lessonId, rating, comment } = req.body || {};
    const me = String(req.user?.id || "");

    // basic field checks
    if (!lessonId || rating == null) {
      return res.status(400).json({ error: "missing_fields" });
    }
    const r = Number(rating);
    if (!(r >= 1 && r <= 5)) {
      return res.status(400).json({ error: "invalid_rating" });
    }

    // only the lesson's student may rate, and only if status=completed
    const lesson = await Lesson.findById(lessonId).select("studentId status");
    if (!lesson) return res.status(404).json({ error: "lesson_not_found" });

    const studentId = String(lesson.studentId || "");
    if (studentId !== me) {
      return res.status(403).json({ error: "not_your_lesson" });
    }
    if (lesson.status !== "completed") {
      return res.status(400).json({ error: "not_completed" });
    }

    // unique index on (lessonId, studentId) should enforce single review
    const fb = await Feedback.create({
      lessonId,
      studentId: lesson.studentId,
      rating: r,
      comment: (comment || "").trim(),
    });

    res.json({ ok: true, feedback: fb });
  } catch (e) {
    // duplicate key => already rated
    if (e?.code === 11000) {
      return res.status(409).json({ error: "already_rated" });
    }
    console.error(e);
    res.status(500).json({ error: "feedback_failed", details: e.message });
  }
});

// ------------------------------------------------------------
// GET /api/feedback/lesson/:lessonId/mine
// Has the current user already left feedback for this lesson?
// Returns: { exists: boolean, feedback? }
// ------------------------------------------------------------
router.get("/lesson/:lessonId/mine", authenticate, async (req, res) => {
  try {
    const { lessonId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(lessonId)) {
      return res.status(400).json({ error: "invalid_lesson_id" });
    }

    const fb = await Feedback.findOne({
      lessonId: new mongoose.Types.ObjectId(lessonId),
      studentId: req.user.id,
    })
      .select("_id rating comment createdAt")
      .lean();

    if (!fb) return res.json({ exists: false });
    res.json({ exists: true, feedback: fb });
  } catch (e) {
    console.error("GET /feedback/lesson/:lessonId/mine error:", e);
    res.status(500).json({ error: "check_failed", details: e.message });
  }
});

// ------------------------------------------------------------
// GET /api/feedback/teacher/:teacherId/summary
// Average rating and total count for a teacher.
// Returns: { average: number|null (rounded to 1 decimal), count: number }
// ------------------------------------------------------------
router.get("/teacher/:teacherId/summary", authenticate, async (req, res) => {
  try {
    const { teacherId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(teacherId)) {
      return res.status(400).json({ error: "invalid_teacher_id" });
    }

    // Join Feedback → Lesson to filter by teacher, then compute avg + count
    const result = await Feedback.aggregate([
      {
        $lookup: {
          from: "lessons",
          localField: "lessonId",
          foreignField: "_id",
          as: "lesson",
        },
      },
      { $unwind: "$lesson" },
      { $match: { "lesson.teacherId": new mongoose.Types.ObjectId(teacherId) } },
      { $group: { _id: null, avg: { $avg: "$rating" }, count: { $sum: 1 } } },
    ]);

    if (!result.length) return res.json({ average: null, count: 0 });

    const average = Math.round(result[0].avg * 10) / 10; // 1 decimal place
    res.json({ average, count: result[0].count });
  } catch (e) {
    console.error("summary error", e);
    res.status(500).json({ error: "summary_failed", details: e.message });
  }
});

// ------------------------------------------------------------
// GET /api/feedback
// Admin list with filters + pagination.
// Query:
//  - from=YYYY-MM-DD, to=YYYY-MM-DD (filters Feedback.createdAt, UTC days)
//  - teacherId, studentId, courseId (via lesson join)
//  - ratingMin, ratingMax
//  - q        (regex search in comment)
//  - sort     (e.g. -createdAt, rating)
//  - page, limit
// ------------------------------------------------------------
router.get("/", authenticate, authorize("admin"), async (req, res) => {
  try {
    // ---- Dates (createdAt range, inclusive day range in UTC) -----------
    const from = parseYmd(req.query.from);
    const toRaw = parseYmd(req.query.to);
    const to =
      toRaw && new Date(toRaw.getTime() + 24 * 3600 * 1000 - 1); // end-of-day

    // ---- IDs ------------------------------------------------------------
    const teacherId = toId(req.query.teacherId);
    const studentId = toId(req.query.studentId);
    const courseId = toId(req.query.courseId); // effective only if lessons have courseId

    // ---- Numbers & search ----------------------------------------------
    const ratingMin = Number.isFinite(+req.query.ratingMin)
      ? Number(req.query.ratingMin)
      : undefined;
    const ratingMax = Number.isFinite(+req.query.ratingMax)
      ? Number(req.query.ratingMax)
      : undefined;
    const q = (req.query.q || "").trim();

    // ---- Pagination & sort ---------------------------------------------
    const page = Math.max(1, num(req.query.page, 1));
    const limit = Math.min(100, Math.max(1, num(req.query.limit, 20)));
    const skip = (page - 1) * limit;

    const sortParam = String(req.query.sort || "-createdAt");
    const sort = {};
    // allow "-field" or "field"
    sort[sortParam.replace("-", "")] = sortParam.startsWith("-") ? -1 : 1;

    // ---- Build aggregation pipeline ------------------------------------
    const pipeline = [];

    // Base match on Feedback fields (createdAt, rating, studentId, comment search)
    const baseMatch = {};
    if (from || to) {
      baseMatch.createdAt = {};
      if (from) baseMatch.createdAt.$gte = from;
      if (to) baseMatch.createdAt.$lte = to;
    }
    if (Number.isFinite(ratingMin)) {
      baseMatch.rating = { ...(baseMatch.rating || {}), $gte: ratingMin };
    }
    if (Number.isFinite(ratingMax)) {
      baseMatch.rating = { ...(baseMatch.rating || {}), $lte: ratingMax };
    }
    if (studentId) baseMatch.studentId = studentId;
    if (q) baseMatch.comment = { $regex: q, $options: "i" };

    if (Object.keys(baseMatch).length) pipeline.push({ $match: baseMatch });

    // Join lesson for contextual filters (teacher/course) and projection
    pipeline.push(
      {
        $lookup: {
          from: "lessons",
          localField: "lessonId",
          foreignField: "_id",
          as: "lesson",
        },
      },
      { $unwind: "$lesson" }
    );

    // Optional lesson-based filters
    const lessonMatch = {};
    if (teacherId) lessonMatch["lesson.teacherId"] = teacherId;
    if (courseId) lessonMatch["lesson.courseId"] = courseId; // if your Lesson model has it
    if (Object.keys(lessonMatch).length) pipeline.push({ $match: lessonMatch });

    // Join teacher & student user docs for display (optional, not required for filtering)
    pipeline.push(
      {
        $lookup: {
          from: "users",
          localField: "lesson.teacherId",
          foreignField: "_id",
          as: "teacher",
        },
      },
      { $unwind: { path: "$teacher", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "users",
          localField: "studentId",
          foreignField: "_id",
          as: "student",
        },
      },
      { $unwind: { path: "$student", preserveNullAndEmptyArrays: true } }
    );

    // Sort, paginate, and count in one pass
    pipeline.push(
      { $sort: sort },
      {
        $facet: {
          items: [
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: 1,
                rating: 1,
                comment: 1,
                createdAt: 1,
                lesson: {
                  _id: "$lesson._id",
                  date: "$lesson.date",
                  status: "$lesson.status",
                  courseId: "$lesson.courseId",
                },
                teacher: {
                  _id: "$teacher._id",
                  name: "$teacher.name",
                  email: "$teacher.email",
                },
                student: {
                  _id: "$student._id",
                  name: "$student.name",
                  email: "$student.email",
                },
              },
            },
          ],
          meta: [{ $count: "total" }],
        },
      }
    );

    const [result] = await Feedback.aggregate(pipeline);
    const items = result?.items || [];
    const total = result?.meta?.[0]?.total || 0;

    res.json({
      page,
      limit,
      total,
      pages: Math.ceil(total / limit) || 1,
      items,
    });
  } catch (e) {
    console.error("GET /feedback error:", e);
    res.status(500).json({ error: "list_failed", details: e.message });
  }
});

module.exports = router;
