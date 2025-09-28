// server/routes/announcements.js
//
// Provides announcements (like a news feed / noticeboard).
//
// Routes:
//   GET    /api/announcements        → list published announcements
//   POST   /api/announcements        → create new (admin only)
//   DELETE /api/announcements/:id    → delete by ID (admin only)
//
// Notes:
// - Uses `publishAt` to schedule announcements (only show if time has passed).
// - Admin-created; stored in MongoDB via Announcement model.
// - Also pushes a real-time notification via socket.io (best-effort).

const express = require("express");
const { authenticate, authorize } = require("../middleware/auth");
const Announcement = require("../models/Announcement");
const { pushNotification } = require("../services/notify");

const router = express.Router();

/* -------------------------------------------------------------------------- */
/* GET / → Public list of announcements                                       */
/* -------------------------------------------------------------------------- */
router.get("/", authenticate, async (req, res) => {
  try {
    // Only announcements that are already "live"
    const items = await Announcement.find({ publishAt: { $lte: new Date() } })
      .sort({ publishAt: -1 })
      .limit(100)
      .lean();

    res.json(items);
  } catch (err) {
    console.error("Announcements list failed:", err);
    res.status(500).json({ error: "failed_to_fetch_announcements" });
  }
});

/* -------------------------------------------------------------------------- */
/* POST / → Create announcement (Admin only)                                  */
/* -------------------------------------------------------------------------- */
router.post("/", authenticate, authorize("admin"), async (req, res) => {
  try {
    const { title, body, audience = "all", publishAt = new Date() } = req.body || {};

    if (!title || !body) {
      return res.status(400).json({ error: "title_and_body_required" });
    }

    const doc = await Announcement.create({
      title,
      body,
      audience,
      publishAt,
      authorId: req.user.id,
    });

    // Optional: push socket.io notification (best-effort, non-blocking)
    try {
      await pushNotification(req.app.get("io"), {
        userId: req.user.id,
        type: "system",
        title: `Announcement: ${title}`,
        body,
        data: { id: doc._id },
      });
    } catch (notifyErr) {
      console.warn("pushNotification failed:", notifyErr.message);
    }

    res.json(doc);
  } catch (err) {
    console.error("Create announcement failed:", err);
    res.status(500).json({ error: "failed_to_create_announcement" });
  }
});

/* -------------------------------------------------------------------------- */
/* DELETE /:id → Delete announcement (Admin only)                             */
/* -------------------------------------------------------------------------- */
router.delete("/:id", authenticate, authorize("admin"), async (req, res) => {
  try {
    const deleted = await Announcement.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: "announcement_not_found" });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("Delete announcement failed:", err);
    res.status(500).json({ error: "failed_to_delete_announcement" });
  }
});

module.exports = router;
