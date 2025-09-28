// server/seed.js
// -----------------------------------------------------------------------------
// Purpose:
//   Minimal seeding script to populate your MongoDB with one admin, one teacher,
//   one student, and a sample "Guitar" course assigned to the teacher.
//
// How to run:
//   1) Ensure you have a .env file (one level up from /server) that includes:
//        MONGO_URI=mongodb+srv://<user>:<pass>@<cluster>/<dbName>?retryWrites=true&w=majority
//   2) From the /server directory, run:
//        node seed.js
//
// Notes:
//   • This script is idempotent for users: it uses upsert to create or update
//     the 3 base users on each run (password is re-hashed each run).
//   • Courses are cleared (deleteMany) every time, then a fresh "Guitar" course
//     is inserted, pointing to the teacher user.
// -----------------------------------------------------------------------------

require("dotenv").config({ path: "../.env" }); // load env from project root
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

// Mongoose models
const User = require("./models/User");
const Course = require("./models/Course");

// -----------------------------
// Configurable constants
// -----------------------------
const SALT_ROUNDS = 8;

// Base users to seed (emails double as stable identifiers)
const ADMIN_EMAIL = "admin@example.com";
const TEACHER_EMAIL = "teacher@example.com";
const STUDENT_EMAIL = "student@example.com";

// Entry point
async function run() {
  // 1) Validate required env
  if (!process.env.MONGO_URI) {
    console.error(
      "❌ MONGO_URI is missing. Add it to ../.env (relative to /server) and retry."
    );
    process.exit(1);
  }

  // 2) Connect to MongoDB
  await mongoose.connect(process.env.MONGO_URI);
  console.log("✅ Connected to MongoDB");

  try {
    // 3) Upsert base users
    //    - findOneAndUpdate with { upsert: true } ensures a user exists after this call
    //    - new: true returns the updated/created document
    //    - We re-hash the password on each run to keep the script simple
    const [admin, teacher, student] = await Promise.all([
      User.findOneAndUpdate(
        { email: ADMIN_EMAIL }, // query by unique email
        {
          name: "Admin",
          email: ADMIN_EMAIL,
          password: bcrypt.hashSync("Passw0rd!", SALT_ROUNDS),
          role: "admin",
        },
        { upsert: true, new: true }
      ),
      User.findOneAndUpdate(
        { email: TEACHER_EMAIL },
        {
          name: "Teacher",
          email: TEACHER_EMAIL,
          password: bcrypt.hashSync("Passw0rd!", SALT_ROUNDS),
          role: "teacher",
        },
        { upsert: true, new: true }
      ),
      User.findOneAndUpdate(
        { email: STUDENT_EMAIL },
        {
          name: "Student",
          email: STUDENT_EMAIL,
          password: bcrypt.hashSync("Passw0rd!", SALT_ROUNDS),
          role: "student",
        },
        { upsert: true, new: true }
      ),
    ]);

    console.log("👤 Seeded users:");
    console.log("   •", admin.email, "(admin)");
    console.log("   •", teacher.email, "(teacher)");
    console.log("   •", student.email, "(student)");

    // 4) Reset courses and create a sample one
    //    - We wipe courses intentionally so this script always leaves a known state
    await Course.deleteMany({});
    console.log("🗑️  Cleared existing courses");

    // Create a single "Guitar" course assigned to the teacher
    const guitar = await Course.create({
      title: "Guitar",
      teacherId: teacher._id, // reference the teacher we just upserted
      capacity: 10,
    });

    // 5) Final summary log
    console.log("📚 Seeded course:", guitar.title);
    console.log("✅ Done seeding.");
  } finally {
    // 6) Disconnect no matter what (even on errors in try block)
    await mongoose.disconnect();
    console.log("🔌 Disconnected from MongoDB");
  }
}

// Run the script
run().catch((err) => {
  console.error("❌ Seeding failed:", err);
  process.exit(1);
});
