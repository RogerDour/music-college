// server/routes/messages.js

/**
 * Message History Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Fetch message history for:
 *     - Course rooms: "course:<courseId>"
 *     - Private DMs:  "private:<userA>:<userB>" or legacy "<userA>:<userB>"
 *
 * AuthZ & access rules:
 *   - Course rooms → allowed if:
 *       * admin, OR
 *       * the course's teacher, OR
 *       * a student enrolled in the course (based on Course.students array)
 *   - Private rooms → caller must be one of the two user IDs in the room
 *
 * Endpoint:
 *   GET /api/messages/:roomId?limit=50
 *     - roomId examples:
 *         course:66a1b...     (course chat)
 *         private:uidA:uidB   (normalized DM)
 *         uidA:uidB           (legacy DM; still supported)
 *     - limit: number (max 200), default 50
 *
 * Notes:
 *   - Results are returned ascending by createdAt.
 *   - For private DMs we read both the legacy and normalized IDs to cover old messages.
 */

const express = require("express");
const { authenticate } = require("../middleware/auth");
const Message = require("../models/Message");
const Course = require("../models/Course");

const router = express.Router();

/**
 * Normalize a private room ID so the smaller lexicographic user id comes first.
 * Ensures "private:A:B" and "private:B:A" map to the same canonical room.
 * @param {string} a
 * @param {string} b
 * @returns {`private:${string}:${string}`}
 */
function normalizePrivate(a, b) {
  const A = String(a), B = String(b);
  return A < B ? `private:${A}:${B}` : `private:${B}:${A}`;
}

/**
 * Check whether a user is a member of a course room.
 * Same membership rule used by sockets:
 *   - admin → always allowed
 *   - teacher → allowed if teacherId matches
 *   - student → allowed if present in Course.students array
 * @param {string} userId
 * @param {"admin"|"teacher"|"student"|string} role
 * @param {string} courseId
 * @returns {Promise<boolean>}
 */
async function isCourseMember(userId, role, courseId) {
  if (!courseId) return false;
  if (role === "admin") return true;

  const course = await Course.findById(courseId)
    .select("teacherId students")
    .lean();
  if (!course) return false;

  const uid = String(userId);
  const isTeacher = course.teacherId && String(course.teacherId) === uid;
  const isStudent =
    Array.isArray(course.students) &&
    course.students.some((s) => String(s) === uid);

  return isTeacher || isStudent;
}

/**
 * GET /api/messages/:roomId?limit=50
 * Fetch messages for a room (course or private).
 */
router.get("/:roomId", authenticate, async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit || 50), 200);
    const roomId = String(req.params.roomId);

    // ------------------------------------------------------------
    // Course rooms: "course:<courseId>"
    // ------------------------------------------------------------
    if (roomId.startsWith("course:")) {
      const courseId = roomId.split(":")[1];

      const ok = await isCourseMember(req.user.id, req.user.role, courseId);
      if (!ok)
        return res
          .status(403)
          .json({ error: "Not a participant in this course" });

      const msgs = await Message.find({ roomId })
        .sort({ createdAt: 1 })
        .limit(limit)
        .populate("from", "name") // show sender's display name
        .lean();

      return res.json(msgs);
    }

    // ------------------------------------------------------------
    // Private rooms:
    //  - normalized: "private:<A>:<B>"
    //  - legacy:     "<A>:<B>"
    // We support both by querying the union in case some old msgs used legacy.
    // Caller must be either <A> or <B>.
    // ------------------------------------------------------------
    if (roomId.includes(":")) {
      let legacy = roomId;
      let normalized = roomId;

      if (!roomId.startsWith("private:")) {
        // Convert "A:B" -> "private:<A>:<B>"
        const [a, b] = roomId.split(":");
        normalized = normalizePrivate(a, b);
      } else {
        // "private:A:B" -> legacy "A:B" for backward-compat matching
        const [, a, b] = roomId.split(":");
        legacy = `${a}:${b}`;
      }

      // Access check: requester must be one of the two users
      const me = String(req.user.id);
      const [, uA, uB] = normalized.split(":");
      if (me !== uA && me !== uB) {
        return res
          .status(403)
          .json({ error: "Not a participant in this room" });
      }

      const msgs = await Message.find({
        roomId: { $in: [legacy, normalized] },
      })
        .sort({ createdAt: 1 })
        .limit(limit)
        .populate("from", "name")
        .lean();

      return res.json(msgs);
    }

    // ------------------------------------------------------------
    // Fallback: arbitrary room id (no special semantics)
    // Caller must be authenticated; no additional check here.
    // ------------------------------------------------------------
    const msgs = await Message.find({ roomId })
      .sort({ createdAt: 1 })
      .limit(limit)
      .populate("from", "name")
      .lean();

    res.json(msgs);
  } catch (e) {
    console.error("GET /api/messages error:", e);
    res.status(500).json({ error: "Failed to load messages" });
  }
});

module.exports = router;
