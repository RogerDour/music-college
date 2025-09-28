```markdown
# 🎵 Music College Platform

A **full-stack MVP** for managing a small online music college — built with **React (Vite + MUI + Router + i18n)** and **Node.js (Express + MongoDB + JWT + Nodemailer)**.  
Supports **students, teachers, and admins** with role-based dashboards, scheduling algorithms (Greedy + Backtracking), lesson management, and multilingual UI.  
This project was my **technical software engineering graduation project**, delivered iteratively over ~3 months.

[![Stack](https://img.shields.io/badge/Stack-React%2C%20Node.js%2C%20MongoDB-blue)]()
[![License](https://img.shields.io/badge/license-MIT-green.svg)]()

---

## ⚡ TL;DR (Recruiters / Professors)

- **Full-stack MVP**: Role-based dashboards for students, teachers, and admins.
- **Scheduling engine**: Greedy first, Backtracking fallback, recurring lessons, configurable buffers.
- **Core features**: Auth (JWT), password reset via email, availability/holidays, lessons CRUD, requests, tasks, submissions, materials, chat, notifications, analytics.
- **Stack**: React + Vite + MUI + Router + i18n; Node.js + Express + MongoDB + JWT; Nodemailer; optional Google OAuth; Jest tests.
- **Timeline**: Planned as a 30-day roadmap, actually shipped iteratively over ~3 months while learning.

---

## 🚀 Live Demo & Quick Links

- 🔗 **Live Demo**: _Coming soon_
- 📂 **Repo**: [github.com/RogerDour/music-college](https://github.com/RogerDour/music-college)
- 📖 **Docs**: _(TBD)_

---

## ✨ Features by Role

### 👨‍🎓 Student

- View dashboard with schedule & tasks
- Request lessons (auto-suggest via scheduling engine)
- Upload submissions, download materials
- Receive notifications and chat with teachers

### 👨‍🏫 Teacher

- Manage availability & holidays
- Approve/reject lesson requests
- Upload materials and tasks
- View student progress and submissions

### 👩‍💼 Admin

- Manage users, courses, and lessons (CRUD)
- Assign roles (student/teacher)
- Resolve scheduling conflicts & approvals
- Access analytics dashboard

---

## 🏗️ Architecture

**Repo layout**
```

client/ → React (Vite, MUI, Router, i18n)
server/ → Node.js + Express + MongoDB

````

**High-level diagram**
```mermaid
flowchart LR
  A[Client: React + Vite + MUI + i18n] <--> B[API: Express + JWT]
  B <--> C[(MongoDB)]
  A -->|Auth, Lessons, Materials, Chat| B
  B -->|CRUD, Scheduling Logs| C
````

---

## 📅 Scheduling Engine

- **Greedy**: picks the earliest mutual slot that satisfies teacher+student availability, duration, buffers, holidays, and grid.
- **Backtracking**: explores minimal shifts and nearby candidates when Greedy fails (e.g., off-grid by 5–10 min, buffer expansion).
- **Buffer**: configurable padding before/after lessons.
- **Recurring**: weekly repetition rules with exceptions/holidays.
- **Logging**: stores attempts for debugging (see `server/models/SchedulingLog.js`).

---

## 🖼️ Screenshots

> add real images you already committed in `/screenshots/`

- ![Login](screenshots/login2.png)
- ![Dashboard](screenshots/day7-routing-navigation.png)
- ![Suggest Lesson](screenshots/day8-forms.png)
- ![MUI + i18n](screenshots/day9-material-ui-i18n.png)

---

## 🛠️ Getting Started

### Prerequisites

- Node.js ≥ 18
- MongoDB (local or Atlas)
- Git

### Windows (PowerShell)

```powershell
git clone https://github.com/RogerDour/music-college.git
cd music-college

# install deps
cd client; npm install
cd ../server; npm install

# run (two terminals or use one-command below)
cd ../client; npm run dev
cd ../server; npm run dev
```

### macOS / Linux (bash)

```bash
git clone https://github.com/RogerDour/music-college.git
cd music-college

(cd client && npm install)
(cd server && npm install)

npm --prefix client run dev   # http://localhost:5173
npm --prefix server run dev   # http://localhost:5000
```

**One-command dev (root)**

```jsonc
// package.json (at repo root) – add this "scripts" section and run: npm run dev
{
  "scripts": {
    "dev": "node -e \"const {spawn}=require('child_process'); const p1=spawn('npm',['--prefix','client','run','dev'],{stdio:'inherit'}); const p2=spawn('npm',['--prefix','server','run','dev'],{stdio:'inherit'});\"",
  },
}
```

---

### `.env` Samples

**server/.env**

```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/music_college
JWT_SECRET=supersecretkey

# Email (Nodemailer)
EMAIL_USER=you@example.com
EMAIL_PASS=yourpassword

# OAuth (optional)
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
```

**client/.env**

```env
VITE_API_URL=http://localhost:5000/api
VITE_DEFAULT_LANG=en
```

> Keep real secrets out of Git. Commit only `.env.example`.

---

## 🔌 API Overview (sample)

> Adjust paths to match your actual route names.

- `POST /api/auth/signup` – Create account
- `POST /api/auth/login` – Login (JWT)
- `POST /api/auth/forgot` – Send password reset email
- `GET /api/lessons/suggest` – Suggest lesson (Greedy/Backtracking)
- `POST /api/lessons` – Create lesson
- `PATCH /api/lessons/:id` – Update lesson
- `DELETE /api/lessons/:id` – Delete lesson
- `GET /api/courses/:id/materials` – Fetch materials
- `POST /api/chat/:room` – Send message

---

## 🧪 Testing

**Server (Jest)**

```bash
cd server
npm test
```

**Client**

```bash
cd client
npm test
```

---

## ☁️ Deployment

**Client**

- Vercel / Netlify
- Set `VITE_API_URL`

**Server**

- Render / Railway / VPS
- Set env vars from `.env` (PORT, MONGO*URI, JWT_SECRET, EMAIL*\*, OAuth keys)

---

## 📊 Roadmap vs Actual

**Planned: 30-day roadmap**

- Phase 1: Setup & fundamentals (Days 1–5)
- Phase 2: React basics (6–11)
- Phase 3: Backend + auth (12–17)
- Phase 4: Scheduling + features (18–25)
- Phase 5: Testing & polish (26–28)
- Phase 6: Deployment + docs (29–30)

**Actual: ~3 months**

- **May 28**: Initial repo + client/server skeleton
- **Jun**: React UI, basic auth, Mongo setup
- **Jul**: RBAC dashboards, scheduling (Greedy + Backtracking), lessons CRUD
- **Aug**: Notifications, chat, analytics, i18n polish, tests, docs

---

## 📄 License & Credits

- Licensed under **MIT**.
- Built as a graduation project at ORT Braude College / Open University.
- Stack inspiration from MERN boilerplates and scheduling algorithm references.

---

## 🎬 Demo Script (3–5 min)

1. **Login** (student/teacher/admin) → role dashboards
2. **Student**: request a lesson → “Suggest Lesson” auto-fill
3. **Teacher**: approve request, upload material, assign task
4. **Student**: upload submission, check notifications, switch language (EN/HE)
5. **Admin**: analytics, manage users/courses

````

---

### Commit the README change
```powershell
git add README.md
git commit -m "Docs: polish README (diagram, screenshots, one-command dev)"
git push
````
