// client/src/pages/MyLessons.jsx
// -----------------------------------------------------------------------------
// MyLessons (Student view)
// - Lists ONLY the logged-in student's lessons (server enforces role filter).
// - Client-side filters via useLessons hook (status + search).
// - Student actions: mark attendance, cancel lesson, rate completed lessons.
// - Snackbar for UX feedback.
// -----------------------------------------------------------------------------

import {
  Box,
  Paper,
  Stack,
  Typography,
  Grid,
  Snackbar,
  Alert,
  CircularProgress,
} from "@mui/material";
import { useState } from "react";

import { getMyLessons, updateLesson } from "../api/lessons";
import { submitFeedback, getMyLessonFeedback } from "../api/feedback"; // ⬅️ rating API

import { useLessons } from "../features/lessons/useLessons";
import LessonsToolbar from "../features/lessons/LessonsToolbar";
import LessonCard from "../features/lessons/LessonCard";
import RateDialog from "../components/RateDialog"; // ⬅️ small dialog to collect rating

export default function MyLessons() {
  // ---------------------------------------------------------------------------
  // Fetch + filter state (the hook fetches ONLY this student's lessons)
  // ---------------------------------------------------------------------------
  const {
    loading,    // true while fetching
    lessons,    // filtered lessons list
    allCount,   // total before filters
    setAll,     // replace items after local update
    refresh,    // refetch from server
    status, setStatus,
    q, setQ,
  } = useLessons(getMyLessons);

  // ---------------------------------------------------------------------------
  // Snackbar (UX feedback)
  // ---------------------------------------------------------------------------
  const [snack, setSnack] = useState({ open: false, msg: "", sev: "info" });
  const notify = (msg, sev = "info") => setSnack({ open: true, msg, sev });

  // ---------------------------------------------------------------------------
  // Attendance toggle (student self-mark or teacher-approved)
  // ---------------------------------------------------------------------------
  const toggleAttended = async (lesson) => {
    try {
      const res = await updateLesson(lesson._id, { attended: !lesson.attended });
      setAll((prev) => (prev ?? []).map((l) => (l._id === lesson._id ? res.data : l)));
      notify(`Attendance ${!lesson.attended ? "marked" : "cleared"}`, "success");
    } catch {
      notify("Failed to update attendance.", "error");
    }
  };

  // ---------------------------------------------------------------------------
  // Cancel lesson (student action on future lessons)
  // ---------------------------------------------------------------------------
  const cancelLesson = async (lesson) => {
    try {
      const res = await updateLesson(lesson._id, { status: "cancelled" });
      setAll((prev) => (prev ?? []).map((l) => (l._id === lesson._id ? res.data : l)));
      notify("Lesson cancelled", "success");
    } catch {
      notify("Failed to cancel lesson.", "error");
    }
  };

  // ---------------------------------------------------------------------------
  // Rating flow (Rate button opens dialog → submit to /feedback)
  // ---------------------------------------------------------------------------
  const [rateOpen, setRateOpen] = useState(false);
  const [rateTarget, setRateTarget] = useState(null); // the lesson being rated

  /** Open the rate dialog; lazily check if the lesson was already rated by me. */
  const openRate = async (lesson) => {
    try {
      const mine = await getMyLessonFeedback(lesson._id); // {exists:boolean}
      if (mine?.exists) {
        notify("You already rated this lesson.", "info");
        return;
      }
    } catch {
      // If check fails, we still allow the student to try to rate (server will guard).
    }
    setRateTarget(lesson);
    setRateOpen(true);
  };

  /** Submit rating to server. The server should infer teacherId/studentId safely. */
  const submitRate = async ({ rating, comment }) => {
    if (!rateTarget) return;
    try {
      await submitFeedback({ lessonId: rateTarget._id, rating, comment });
      setRateOpen(false);
      setRateTarget(null);
      notify("Thanks! Your rating was submitted.", "success");
      // If later you surface per-lesson 'ratedByMe', you can call refresh() here.
    } catch (e) {
      notify(e?.response?.data?.error || "Could not submit rating.", "error");
    }
  };

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  return (
    <Box>
      {/* Page header */}
      <Typography variant="h5" sx={{ mb: 1 }}>
        My Lessons
      </Typography>

      {/* Filters */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <LessonsToolbar
          showOnlyMine={false}  // this page already shows only the student's lessons
          status={status}
          setStatus={setStatus}
          q={q}
          setQ={setQ}
          onRefresh={refresh}
        />
        <Typography variant="body2" sx={{ mt: 1, opacity: 0.7 }}>
          Showing {lessons.length} of {allCount}
        </Typography>
      </Paper>

      {/* List / Loading */}
      {loading ? (
        <Stack direction="row" alignItems="center" spacing={1}>
          <CircularProgress size={20} />
          <Typography variant="body2">Loading…</Typography>
        </Stack>
      ) : (
        <Grid container spacing={2}>
          {lessons.map((lesson) => (
            <Grid item xs={12} md={6} key={lesson._id}>
              <LessonCard
                lesson={lesson}
                onToggleAttended={toggleAttended} // student can mark attendance
                onCancel={cancelLesson}           // student can cancel
                onRate={openRate}                 // ⬅️ enable "Rate" button (handled in LessonCard)
              />
            </Grid>
          ))}
        </Grid>
      )}

      {/* Rate dialog */}
      <RateDialog
        open={rateOpen}
        onClose={() => setRateOpen(false)}
        onSubmit={submitRate}
      />

      {/* Snackbar for feedback messages */}
      <Snackbar
        open={snack.open}
        autoHideDuration={3000}
        onClose={() => setSnack((s) => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          onClose={() => setSnack((s) => ({ ...s, open: false }))}
          severity={snack.sev}
          variant="filled"
          sx={{ width: "100%" }}
        >
          {snack.msg}
        </Alert>
      </Snackbar>
    </Box>
  );
}
