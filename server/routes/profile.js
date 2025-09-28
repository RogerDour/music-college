// server/routes/profile.js

/**
 * Profile Routes
 * ------------------------------------------------------------
 * Purpose:
 *   Read/update the authenticated user's own profile.
 *
 * Endpoints:
 *   GET  /api/profile
 *     → returns current user (without password)
 *   PUT  /api/profile
 *     → updates current user (name, email, password)
 *
 * Security:
 *   - All routes require authentication.
 *   - Role changes are NOT allowed here.
 *   - Password updates are hashed with bcrypt before saving.
 *
 * Notes:
 *   - Email uniqueness errors are handled (E11000).
 *   - Consider adding email verification flow on email change (future).
 */

const express = require("express");
const bcrypt = require("bcryptjs");
const { authenticate } = require("../middleware/auth");
const User = require("../models/User");

const router = express.Router();

/**
 * GET /api/profile
 * Return the current authenticated user (excluding password).
 */
router.get("/", authenticate, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password");
    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  } catch (err) {
    console.error("Profile GET error:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

/**
 * PUT /api/profile
 * Update the authenticated user's profile.
 * Allowed fields:
 *   - name?: string
 *   - email?: string
 *   - password?: string (hashed if provided)
 *
 * Implementation details:
 *   - We build a $set object only with provided fields.
 *   - Role is intentionally not updatable here.
 */
router.put("/", authenticate, async (req, res) => {
  try {
    const updates = {};
    const { name, email, password } = req.body || {};

    if (name) updates.name = name;
    if (email) updates.email = email;

    // Hash password if provided (non-empty)
    if (password && String(password).trim().length > 0) {
      updates.password = await bcrypt.hash(password, 10);
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      { $set: updates },
      { new: true, runValidators: true }
    ).select("-password");

    if (!user) return res.status(404).json({ error: "User not found" });
    res.json(user);
  } catch (err) {
    console.error("Profile PUT error:", err);
    // Handle duplicate email / unique index violations
    if (err.code === 11000) {
      return res.status(400).json({ error: "Email already in use" });
    }
    res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
