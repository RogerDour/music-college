// server/passport.js
// -----------------------------------------------------------------------------
// Purpose:
//   Configure Google OAuth (Passport.js) to allow users to sign in with Google.
//   - If a user with the Google email exists -> log them in.
//   - If not -> create a new "student" user with a random hashed password.
//
// Prereqs (in ../.env):
//   GOOGLE_CLIENT_ID=xxxx
//   GOOGLE_CLIENT_SECRET=xxxx
//   (Optionally) BASE_URL=https://your-domain.com   // if you deploy behind a proxy
//
// How it fits in your app:
//   • This file registers the Google strategy with Passport.
//   • Your auth routes should call `passport.authenticate("google", ...)`.
//   • serializeUser/deserializeUser are used if you enable sessions.
// -----------------------------------------------------------------------------

const passport = require("passport");
const GoogleStrategy = require("passport-google-oauth20").Strategy;
const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const User = require("./models/User");

// -----------------------------
// Configurable constants
// -----------------------------
const SALT_ROUNDS = 8;

// If your app is behind a reverse proxy (e.g., Vercel/Render + Express),
// you can prefer an absolute callbackURL in production. Keeping the relative
// path also works if you set the correct base URL on the Google console.
const CALLBACK_PATH = "/auth/google/callback";

// Helper: make a random strong password for OAuth-only accounts
function makeRandomPassword() {
  // 32 hex chars -> 16 bytes of entropy; good enough for a non-typed password
  return crypto.randomBytes(16).toString("hex");
}

// Register Google OAuth 2.0 strategy
passport.use(
  new GoogleStrategy(
    {
      clientID: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,

      // If you prefer absolute URL in production:
      // callbackURL: `${process.env.BASE_URL || ""}${CALLBACK_PATH}`,
      callbackURL: CALLBACK_PATH,

      // If you ever need the original req (e.g., to store 'next' redirect):
      // passReqToCallback: true,
    },
    // verify callback: runs after Google validates the user
    async (accessToken, refreshToken, profile, done) => {
      try {
        // Defensive checks: not all Google accounts return an email
        const primaryEmail =
          Array.isArray(profile.emails) && profile.emails.length > 0
            ? String(profile.emails[0].value || "").toLowerCase().trim()
            : null;

        if (!primaryEmail) {
          // Without an email we cannot link to your User model safely
          return done(
            new Error("Google account has no accessible email address."),
            null
          );
        }

        // Try to find an existing user by email
        let user = await User.findOne({ email: primaryEmail });

        // If not found, create a new user with role 'student' by default
        if (!user) {
          user = await User.create({
            name: profile.displayName || "Google User",
            email: primaryEmail,
            // Random password because this account authenticates via Google.
            // Users can later set a real password via your "Set/Reset Password" flow.
            password: bcrypt.hashSync(makeRandomPassword(), SALT_ROUNDS),
            role: "student",

            // Optional fields if present in your schema:
            // googleId: profile.id,
            // avatarUrl: profile.photos?.[0]?.value,
            // authProvider: "google",
          });
        }

        // Success: pass the user to Passport
        return done(null, user);
      } catch (err) {
        return done(err, null);
      }
    }
  )
);

// -----------------------------------------------------------------------------
// Sessions (required if you use cookie-session/express-session + Passport)
// If you use a stateless JWT flow only, these can be omitted and you should
// NOT use passport.session() middleware.
// -----------------------------------------------------------------------------

passport.serializeUser((user, done) => {
  // Store only a minimal identifier in the session cookie
  done(null, user.id);
});

passport.deserializeUser(async (id, done) => {
  try {
    // Look up the full user on each request (or cache if needed)
    const user = await User.findById(id);
    if (!user) {
      return done(new Error("User not found for session id"), null);
    }
    done(null, user);
  } catch (err) {
    done(err, null);
  }
});

module.exports = passport;
