// server/routes/auth.js
//
// Handles authentication & authorization:
// - Signup / Login with email+password
// - JWT-based session management
// - Role-protected profile & dashboards
// - Password reset flow (forgot/reset)
// - Google OAuth integration via Passport
//
// Notes:
// - JWT_SECRET must be set in .env
// - Password reset tokens are stored in MongoDB via PasswordResetToken model
// - OAuth callback redirects back to client with ?token=... in query string

require("dotenv").config();

const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const passport = require("passport");

const User = require("../models/User");
const PasswordResetToken = require("../models/PasswordResetToken");
const { authenticate, authorize } = require("../middleware/auth");

const router = express.Router();

// -----------------------------------------------------------------------------
// Config
// -----------------------------------------------------------------------------
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("❌ JWT_SECRET is undefined. Check your .env file!");

// Build the frontend reset-password URL for emails
function buildResetUrl(token, usePath = false) {
  return usePath
    ? `${CLIENT_ORIGIN}/reset-password/${token}` // path param style
    : `${CLIENT_ORIGIN}/reset-password?token=${token}`; // query param style
}

// -----------------------------------------------------------------------------
// Signup
// -----------------------------------------------------------------------------
router.post("/signup", async (req, res) => {
  const { name, email, password, role } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ error: "All fields are required" });
  }

  try {
    const existingUser = await User.findOne({ email });
    if (existingUser)
      return res.status(400).json({ error: "User already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);
    await User.create({
      name,
      email,
      password: hashedPassword,
      role: role || "student", // default role = student
    });

    return res.status(201).json({ message: "User created" });
  } catch (err) {
    console.error("Signup error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// -----------------------------------------------------------------------------
// Login
// -----------------------------------------------------------------------------
router.post("/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password)
    return res.status(400).json({ error: "Email and password are required" });

  const user = await User.findOne({ email });
  if (!user) return res.status(400).json({ error: "Invalid credentials" });
  if (!user.password)
    return res
      .status(500)
      .json({ error: "Server error: User has no password" });

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) return res.status(400).json({ error: "Invalid credentials" });

  // Create JWT token
  const token = jwt.sign(
    { id: user._id, role: user.role },
    JWT_SECRET,
    { expiresIn: "7d" }
  );

  return res.json({
    token,
    user: { id: user._id, name: user.name, role: user.role },
  });
});

// -----------------------------------------------------------------------------
// Profile (Protected)
// -----------------------------------------------------------------------------
router.get(
  "/profile",
  authenticate,
  authorize("admin", "teacher", "student"),
  async (req, res) => {
    try {
      const user = await User.findById(req.user.id).select("-password");
      return res.json(user);
    } catch (err) {
      console.error("Profile fetch error:", err);
      return res.status(500).json({ error: "Internal server error" });
    }
  }
);

// -----------------------------------------------------------------------------
// Dashboards (role-specific welcome endpoints)
// -----------------------------------------------------------------------------
router.get("/student-dashboard", authenticate, authorize("student"), (_req, res) => {
  res.json({ message: "🎓 Welcome to the student dashboard!" });
});

router.get("/teacher-dashboard", authenticate, authorize("teacher"), (_req, res) => {
  res.json({ message: "📚 Welcome to the teacher dashboard!" });
});

router.get("/admin-dashboard", authenticate, authorize("admin"), (_req, res) => {
  res.json({ message: "🛠️ Welcome to the admin dashboard!" });
});

// -----------------------------------------------------------------------------
// Password Reset Flow
// -----------------------------------------------------------------------------

// Step 1: Forgot password (send email with reset link)
async function forgotHandler(req, res) {
  try {
    const { email } = req.body || {};
    if (!email) return res.status(400).json({ error: "email required" });

    const user = await User.findOne({ email });
    // Always respond with {ok:true} to prevent user enumeration
    if (!user) return res.json({ ok: true });

    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + 3600 * 1000); // 1h validity
    await PasswordResetToken.create({ userId: user._id, token, expiresAt });

    const resetUrl = buildResetUrl(token, true);

    if (process.env.NODE_ENV !== "production") {
      console.log("[dev] Password reset URL:", resetUrl);
    }

    // Send mail (if mail service is configured)
    try {
      const { sendMail, resetTemplate } = require("../services/mail");
      const html = resetTemplate({
        title: "Reset your password",
        body: `Click <a href='${resetUrl}'>here</a> to reset your password.`,
      });
      await sendMail({ to: email, subject: "Password reset", html });
    } catch (e) {
      console.warn("email not sent:", e.message);
    }

    return res.json({ ok: true });
  } catch (e) {
    console.error("forgot error", e);
    return res.status(500).json({ error: "failed" });
  }
}

// Step 2: Reset password with token
async function resetHandler(req, res) {
  try {
    const { token, password } = req.body || {};
    if (!token || !password) {
      return res.status(400).json({ error: "token and password required" });
    }

    const rec = await PasswordResetToken.findOne({
      token,
      used: false,
      expiresAt: { $gte: new Date() },
    });
    if (!rec) return res.status(400).json({ error: "invalid or expired token" });

    const hashed = await bcrypt.hash(password, 10);
    await User.findByIdAndUpdate(rec.userId, { password: hashed });

    rec.used = true;
    await rec.save();

    return res.json({ ok: true });
  } catch (e) {
    console.error("reset error", e);
    return res.status(500).json({ error: "failed" });
  }
}

// Mount handlers (aliases for flexibility)
router.post("/forgot", forgotHandler);
router.post("/forgot-password", forgotHandler);
router.post("/reset", resetHandler);
router.post("/reset-password", resetHandler);

// -----------------------------------------------------------------------------
// Google OAuth (via Passport)
// -----------------------------------------------------------------------------
router.get("/google", passport.authenticate("google", { scope: ["profile", "email"] }));

router.get(
  "/google/callback",
  passport.authenticate("google", {
    session: true,
    failureRedirect: "/login?error=google",
  }),
  async (req, res) => {
    try {
      const user = req.user; // populated by Passport
      const token = jwt.sign(
        { id: user._id, role: user.role, name: user.name },
        JWT_SECRET,
        { expiresIn: "7d" }
      );

      // Redirect back to frontend with ?token=...
      const url = new URL("/oauth", CLIENT_ORIGIN);
      url.searchParams.set("token", token);
      return res.redirect(url.toString());
    } catch (e) {
      console.error("Google callback error:", e);
      return res.redirect(`${CLIENT_ORIGIN}/login?error=google`);
    }
  }
);

module.exports = router;
