// client/src/pages/ManageLessons.jsx
// -----------------------------------------------------------------------------
// Manage Lessons page
// - Teachers/Admins can create, edit, delete, mark completed/attended lessons
// - Students can only view and filter lessons (depending on API + role)
// - NEW: Inline "Suggest & Book" for TEACHERS ONLY
//     • teacherId is auto = current user (hidden)
//     • student is chosen by NAME (Autocomplete from listStudents())
//     • finds suggestions via suggestSlots() and books directly
// - Defensive rendering to avoid white screens if network/shape issues occur
// -----------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Stack,
  Typography,
  Paper,
  Grid,
  TextField,
  Button,
  Snackbar,
  Alert,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  CircularProgress,
  Divider,
} from "@mui/material";
import Autocomplete from "@mui/material/Autocomplete";

import {
  getLessons,
  getMyLessons,
  createLesson,
  deleteLesson,
  updateLesson,
  suggestSlots as suggestLessons, // ⬅️ for inline Suggest & Book
} from "../api/lessons";
import { listStudents } from "../api/users"; // ⬅️ Autocomplete options

// Dialog for recurring lessons
import RecurringLessonDialog from "../components/RecurringLessonDialog";

// Shared hook + UI building blocks
import { useLessons } from "../features/lessons/useLessons";
import LessonsToolbar from "../features/lessons/LessonsToolbar";
import LessonCard from "../features/lessons/LessonCard";
// NOTE: We REMOVE the old generic <SuggestAndBook/> use here as requested
import PendingRequests from "../features/lessons/PendingRequests";

// Helper: format a Date → value for <input type="datetime-local" />
function toLocalDatetimeInputValue(d = new Date()) {
  const pad = (n) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export default function ManageLessons() {
  const role = (localStorage.getItem("role") || "").toLowerCase();
  const isTeacher = role === "teacher";
  const isAdmin = role === "admin";
  const currentUserId = localStorage.getItem("userId") || "";

  // ===========================================================================
  // Data loading (all vs "mine")
  // ===========================================================================
  const [onlyMine, setOnlyMine] = useState(false);

  const fetcher = useMemo(
    () => (onlyMine ? getMyLessons : getLessons),
    [onlyMine]
  );

  const {
    loading,
    lessons: lessonsRaw,
    allCount,
    setAll,
    refresh,
    status,
    setStatus,
    q,
    setQ,
    error: loadError,
  } = useLessons(fetcher);

  const lessons = Array.isArray(lessonsRaw) ? lessonsRaw : [];

  // ===========================================================================
  // Notifications (snackbar)
  // ===========================================================================
  const [snack, setSnack] = useState({ open: false, msg: "", sev: "info" });
  const notify = (msg, sev = "info") => setSnack({ open: true, msg, sev });

  const sortByStart = (arr) =>
    [...arr].sort((a, b) => new Date(a.date) - new Date(b.date));

  // ===========================================================================
  // Create/Edit form state
  // ===========================================================================
  const [form, setForm] = useState({
    title: "",
    date: toLocalDatetimeInputValue(),
    duration: 60,
    status: "scheduled",
    studentId: "",
  });
  const [editingId, setEditingId] = useState(null);

  const handleChange = (e) =>
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));

  const resetForm = () =>
    setForm({
      title: "",
      date: toLocalDatetimeInputValue(),
      duration: 60,
      status: "scheduled",
      studentId: "",
    });

  // ===========================================================================
  // CRUD actions
  // ===========================================================================
  const handleCreate = async (e) => {
    e.preventDefault();
    try {
      const res = await createLesson({
        title: form.title.trim(),
        date: form.date,
        duration: Number(form.duration),
        status: form.status,
        studentId: form.studentId || undefined,
      });
      const doc = res?.data || res;
      if (!doc || !doc._id) throw new Error("Unexpected response shape");
      setAll((prev) => sortByStart([...(prev ?? []), doc]));
      resetForm();
      notify("Lesson created ✔️", "success");
    } catch (err) {
      const msg =
        err?.response?.status === 409
          ? err?.response?.data?.message || "Overlapping booking."
          : err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            "Failed to create lesson.";
      notify(msg, "error");
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteLesson(id);
      setAll((prev) => (prev ?? []).filter((l) => String(l._id) !== String(id)));
      notify("Lesson deleted", "success");
    } catch (err) {
      notify(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Failed to delete lesson.",
        "error"
      );
    }
  };

  const toggleComplete = async (lesson) => {
    const newStatus = lesson.status === "completed" ? "scheduled" : "completed";
    const payload = {
      status: newStatus,
      ...(newStatus === "completed" ? { attended: true } : {}),
    };

    try {
      const res = await updateLesson(lesson._id, payload);
      const updated = res?.data || res;
      setAll((prev) =>
        (prev ?? []).map((l) => (l._id === lesson._id ? updated : l))
      );
      notify("Lesson updated", "success");
    } catch (err) {
      notify(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Failed to update lesson.",
        "error"
      );
    }
  };

  const toggleAttended = async (lesson) => {
    try {
      const res = await updateLesson(lesson._id, {
        attended: !lesson.attended,
      });
      const updated = res?.data || res;
      setAll((prev) =>
        (prev ?? []).map((l) => (l._id === lesson._id ? updated : l))
      );
      notify(
        `Attendance ${!lesson.attended ? "marked" : "cleared"}`,
        "success"
      );
    } catch (err) {
      notify(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "Failed to update attendance.",
        "error"
      );
    }
  };

  const toEdit = (lesson) => {
    try {
      setEditingId(lesson._id);
      setForm({
        title: lesson.title || "",
        date: toLocalDatetimeInputValue(new Date(lesson.date)),
        duration: lesson.duration || 60,
        status: lesson.status || "scheduled",
        studentId: lesson.studentId?._id || lesson.studentId || "",
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      notify("Failed to open editor for this lesson.", "error");
    }
  };

  const saveEdit = async (e) => {
    e.preventDefault();
    try {
      const res = await updateLesson(editingId, {
        title: form.title.trim(),
        date: form.date,
        duration: Number(form.duration),
        status: form.status,
        studentId: form.studentId || undefined,
      });
      const updated = res?.data || res;

      setAll((prev) =>
        (prev ?? []).map((l) => (l._id === editingId ? updated : l))
      );
      setEditingId(null);
      resetForm();
      notify("Lesson saved ✔️", "success");
    } catch (err) {
      const msg =
        err?.response?.status === 409
          ? err?.response?.data?.message || "Overlapping booking."
          : err?.response?.data?.message ||
            err?.response?.data?.error ||
            err?.message ||
            "Failed to save lesson.";
      notify(msg, "error");
    }
  };

  // ===========================================================================
  // TEACHER-ONLY: inline "Suggest & Book"
  //   - teacherId = currentUserId (hidden)
  //   - pick student by name/email (Autocomplete)
  //   - find suggestions (suggestLessons) and Book
  // ===========================================================================
  const [students, setStudents] = useState([]); // [{_id, name, email}]
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentObj, setStudentObj] = useState(null);

  const [sgTitle, setSgTitle] = useState("Piano Lesson - Suggested");
  const [sgDuration, setSgDuration] = useState(60);
  const [sgLoading, setSgLoading] = useState(false);
  const [sgErr, setSgErr] = useState("");
  const [sgList, setSgList] = useState([]); // [{start,end}]

  // Load students once for the teacher Autocomplete
  useEffect(() => {
    if (!isTeacher) return;
    setStudentsLoading(true);
    listStudents()
      .then((arr) => setStudents(Array.isArray(arr) ? arr : []))
      .catch((e) => {
        console.error("listStudents failed", e);
        setStudents([]);
      })
      .finally(() => setStudentsLoading(false));
  }, [isTeacher]);

  const runSuggest = async () => {
    setSgErr("");
    setSgList([]);
    if (isTeacher && !studentObj?._id) {
      setSgErr("Please choose a student first.");
      return;
    }
    try {
      setSgLoading(true);
      const { data } = await suggestLessons({
        teacherId: currentUserId,                           // auto teacher
        studentId: studentObj?._id,                         // chosen by name
        durationMinutes: Number(sgDuration) || 60,
        maxSuggestions: 5,
        stepMinutes: 30,
        bufferMinutes: 10,
        days: 7,
        algorithm: "greedy",
      });
      const items = Array.isArray(data?.suggestions) ? data.suggestions : [];
      setSgList(items);
      if (!items.length) setSgErr("No suggestions found. Try widening the search.");
    } catch (e) {
      setSgErr(
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          e?.message ||
          "Failed to get suggestions"
      );
    } finally {
      setSgLoading(false);
    }
  };

  const bookFromSuggest = async (startISO) => {
    try {
      const { data } = await createLesson({
        title: (sgTitle || "Scheduled Lesson").trim(),
        teacherId: currentUserId,            // auto teacher
        studentId: studentObj?._id,          // chosen by name
        date: startISO,
        duration: Number(sgDuration) || 60,
      });
      // add to list and notify
      setAll((prev) => sortByStart([...(prev ?? []), data]));
      setSgList([]);
      notify("Booked from suggestion ✔️", "success");
    } catch (e) {
      notify(
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          e?.message ||
          "Failed to book",
        "error"
      );
    }
  };

  // ===========================================================================
  // Recurring lesson dialog
  // ===========================================================================
  const [openRecurring, setOpenRecurring] = useState(false);

  const handleRecurringCreated = (result) => {
    const created = Array.isArray(result?.created) ? result.created : [];
    const skipped = Array.isArray(result?.skipped) ? result.skipped : [];
    if (created.length) {
      setAll((prev) => sortByStart([...(prev ?? []), ...created]));
    }
    notify(
      `Created ${created.length} lessons${
        skipped.length ? `, skipped ${skipped.length}` : ""
      }.`,
      "success"
    );
  };

  // ===========================================================================
  // Render
  // ===========================================================================
  return (
    <Box>
      {/* Page heading + Recurring button */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ mb: 1 }}
      >
        <Typography variant="h5">Manage Lessons</Typography>
        {(isTeacher || isAdmin) && (
          <Button variant="contained" onClick={() => setOpenRecurring(true)}>
            Add Recurring
          </Button>
        )}
      </Stack>

      {/* Filters (toolbar) */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <LessonsToolbar
          showOnlyMine
          onlyMine={onlyMine}
          setOnlyMine={setOnlyMine}
          status={status}
          setStatus={setStatus}
          q={q}
          setQ={setQ}
          onRefresh={refresh}
        />

        {loadError ? (
          <Alert severity="error" sx={{ mt: 1 }}>
            {String(loadError)}
          </Alert>
        ) : (
          <Typography variant="body2" sx={{ mt: 1, opacity: 0.7 }}>
            Showing {lessons.length} of {Number.isFinite(allCount) ? allCount : "…"}
          </Typography>
        )}
      </Paper>

      {/* Teacher-only helpers */}
      {isTeacher && (
        <>
          <PendingRequests
            notify={notify}
            onApprovedLesson={(lesson) => {
              if (!lesson) return;
              setAll((prev) => sortByStart([...(prev ?? []), lesson]));
            }}
          />

          {/* ===================== SUGGEST & BOOK (Teacher) ===================== */}
          <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
            <Typography variant="h6" sx={{ mb: 1 }}>
              Suggest &amp; Book
            </Typography>

            <Grid container spacing={2} alignItems="center">
              {/* Student picker by NAME/EMAIL (Autocomplete) */}
              <Grid item xs={12} md={4}>
                <Autocomplete
                  options={students}
                  loading={studentsLoading}
                  getOptionLabel={(o) => o?.name || o?.email || ""}
                  isOptionEqualToValue={(a, b) => a?._id === b?._id}
                  value={studentObj}
                  onChange={(_, v) => setStudentObj(v)}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Student"
                      placeholder="Type to search students…"
                      required
                      InputProps={{
                        ...params.InputProps,
                        endAdornment: (
                          <>
                            {studentsLoading ? (
                              <CircularProgress color="inherit" size={16} />
                            ) : null}
                            {params.InputProps.endAdornment}
                          </>
                        ),
                      }}
                    />
                  )}
                />
              </Grid>

              {/* Title & Duration (teacher can tweak before suggesting/booking) */}
              <Grid item xs={12} md={5}>
                <TextField
                  label="Title"
                  value={sgTitle}
                  onChange={(e) => setSgTitle(e.target.value)}
                  fullWidth
                />
              </Grid>
              <Grid item xs={12} md={1.5}>
                <TextField
                  label="Duration (min)"
                  type="number"
                  inputProps={{ min: 15, step: 5 }}
                  value={sgDuration}
                  onChange={(e) =>
                    setSgDuration(parseInt(e.target.value || "60", 10))
                  }
                  fullWidth
                />
              </Grid>
              <Grid item xs={12} md={1.5}>
                <Button
                  variant="contained"
                  onClick={runSuggest}
                  disabled={sgLoading}
                  fullWidth
                >
                  {sgLoading ? "Finding…" : "Find"}
                </Button>
              </Grid>
            </Grid>

            {/* Suggestions results */}
            {sgErr && (
              <Alert severity="error" sx={{ mt: 2 }} onClose={() => setSgErr("")}>
                {sgErr}
              </Alert>
            )}

            {sgList.length > 0 && (
              <>
                <Divider sx={{ my: 2 }} />
                <Stack spacing={1}>
                  {sgList.map((s, i) => (
                    <Paper
                      key={`${s.start}-${i}`}
                      variant="outlined"
                      sx={{
                        p: 1.25,
                        display: "grid",
                        gridTemplateColumns: { xs: "1fr", sm: "1fr auto" },
                        gap: 1,
                        alignItems: "center",
                      }}
                    >
                      <Typography variant="body2">
                        {new Date(s.start).toLocaleString()} —{" "}
                        {new Date(s.end).toLocaleString()}
                      </Typography>
                      <Stack direction="row" spacing={1} justifyContent="flex-end">
                        <Button
                          size="small"
                          variant="contained"
                          onClick={() => bookFromSuggest(s.start)}
                        >
                          Book
                        </Button>
                      </Stack>
                    </Paper>
                  ))}
                </Stack>
              </>
            )}
          </Paper>
          {/* =================== /SUGGEST & BOOK (Teacher) ====================== */}
        </>
      )}

      {/* Create / Edit form */}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Typography variant="subtitle1" sx={{ mb: 1 }}>
          {editingId ? "Edit Lesson" : "Create Lesson"}
        </Typography>

        <Box
          component="form"
          onSubmit={editingId ? saveEdit : handleCreate}
          sx={{ display: "grid", gap: 2 }}
        >
          {/* Title */}
          <TextField
            name="title"
            label="Lesson Title"
            value={form.title}
            onChange={handleChange}
            required
            fullWidth
          />

          {/* Date + Duration + Status */}
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                name="date"
                label="Start"
                type="datetime-local"
                value={form.date}
                onChange={handleChange}
                required
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                name="duration"
                label="Duration (min)"
                type="number"
                inputProps={{ min: 15, max: 240 }}
                value={form.duration}
                onChange={handleChange}
                fullWidth
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <FormControl size="small" fullWidth>
                <InputLabel id="status-edit-label">Status</InputLabel>
                <Select
                  labelId="status-edit-label"
                  name="status"
                  label="Status"
                  value={form.status}
                  onChange={handleChange}
                >
                  <MenuItem value="scheduled">scheduled</MenuItem>
                  <MenuItem value="completed">completed</MenuItem>
                  <MenuItem value="cancelled">cancelled</MenuItem>
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          {/* Optional student ID (kept as-is for manual creation) */}
          <TextField
            name="studentId"
            label="Student ID (optional)"
            value={form.studentId}
            onChange={handleChange}
            fullWidth
          />

          {/* Action buttons */}
          <Stack direction="row" spacing={1}>
            <Button variant="contained" type="submit">
              {editingId ? "Save" : "Create"}
            </Button>
            {editingId && (
              <Button
                variant="text"
                onClick={() => {
                  setEditingId(null);
                  resetForm();
                }}
              >
                Cancel
              </Button>
            )}
          </Stack>
        </Box>
      </Paper>

      {/* Lesson list */}
      {loading ? (
        <Stack direction="row" alignItems="center" spacing={1}>
          <CircularProgress size={20} />
          <Typography variant="body2">Loading…</Typography>
        </Stack>
      ) : (
        <Grid container spacing={2}>
          {(lessons || []).map((lesson) => (
            <Grid item xs={12} md={6} key={lesson._id}>
              <LessonCard
                lesson={lesson}
                onEdit={toEdit}
                onToggleComplete={toggleComplete}
                onToggleAttended={toggleAttended}
                onDelete={handleDelete}
              />
            </Grid>
          ))}
        </Grid>
      )}

      {/* Recurring lesson dialog */}
      <RecurringLessonDialog
        open={openRecurring}
        onClose={() => setOpenRecurring(false)}
        onCreated={handleRecurringCreated}
        defaultTeacherId={isTeacher ? currentUserId : ""}
      />

      {/* Snackbar */}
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
