// client/src/pages/SuggestLesson.jsx
// ==============================
// This page lets users (students, teachers, admins) suggest and book lessons.
// Features include:
//   - Selecting teacher/student pairs
//   - Suggesting possible lesson slots using backend API
//   - Confirming lessons (teachers/admins)
//   - Requesting lessons (students)
//   - Viewing and refreshing student requests
// ==============================

import { useState, useEffect, useMemo } from "react";
import {
  Box,
  Container,
  Paper,
  Grid,
  Stack,
  Typography,
  TextField,
  Button,
  Alert,
  Collapse,
  Divider,
  Chip,
  IconButton,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  CircularProgress,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";

// API functions
import { createLesson, suggestSlots as suggestLessons } from "../api/lessons";
import { createRequest, getMyRequests } from "../api/requests";
import { listTeachers, listStudents } from "../api/users";

export default function SuggestLesson() {
  /* ========= ROLE + CURRENT USER ========= */
  const role = (localStorage.getItem("role") || "").toLowerCase(); // logged-in role
  const me = JSON.parse(localStorage.getItem("user") || "{}"); // logged-in user object

  // Auto-assign IDs depending on role
  const [teacherId, setTeacherId] = useState(role === "teacher" ? me._id : "");
  const [studentId, setStudentId] = useState(role === "student" ? me._id : "");

  /* ========= DROPDOWN OPTIONS ========= */
  const [teachers, setTeachers] = useState([]); // list of teachers for dropdown
  const [students, setStudents] = useState([]); // list of students for dropdown

  /* ========= BASIC FORM FIELDS ========= */
  const [title, setTitle] = useState("Scheduled Lesson"); // lesson title
  const [durationMinutes, setDurationMinutes] = useState(60); // default: 1 hr

  /* ========= ADVANCED OPTIONS ========= */
  // These control the lesson slot search algorithm
  const [algorithm, setAlgorithm] = useState("greedy"); // "greedy" or "backtracking"
  const [maxSuggestions, setMaxSuggestions] = useState(5); // how many slots to return
  const [stepMinutes, setStepMinutes] = useState(30); // step size between slots
  const [bufferMinutes, setBufferMinutes] = useState(10); // gap before/after lessons
  const [days, setDays] = useState(7); // search within X days into the future
  const [from, setFrom] = useState(""); // optional: start date (ISO)

  /* ========= UI STATE ========= */
  const [openAdvanced, setOpenAdvanced] = useState(true); // toggle advanced UI
  const [suggestions, setSuggestions] = useState([]); // suggested slots
  const [loading, setLoading] = useState(false); // loading indicator
  const [err, setErr] = useState(""); // error message state

  /* ========= LOAD TEACHERS / STUDENTS ========= */
  useEffect(() => {
    // Students & admins can select teachers
    if (role === "student" || role === "admin") {
      listTeachers().then(setTeachers).catch(console.error);
    }
    // Teachers & admins can select students
    if (role === "teacher" || role === "admin") {
      listStudents().then(setStudents).catch(console.error);
    }
  }, [role]);

  /* ========= REQUESTS (STUDENT ONLY) ========= */
  const [reqItems, setReqItems] = useState([]); // all requests by student
  const [reqCounts, setReqCounts] = useState({
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [reqLoading, setReqLoading] = useState(false);

  // Load student’s lesson requests from backend
  const loadMyRequests = async () => {
    if (role !== "student") return;
    setReqLoading(true);
    try {
      const { data } = await getMyRequests();
      setReqItems(Array.isArray(data?.items) ? data.items : []);
      setReqCounts(data?.counts || { pending: 0, approved: 0, rejected: 0 });
    } catch (e) {
      console.error("loadMyRequests failed", e?.response?.data || e.message);
    } finally {
      setReqLoading(false);
    }
  };

  useEffect(() => {
    loadMyRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  // Memoized grouping of requests by status
  const grouped = useMemo(() => {
    const g = { pending: [], approved: [], rejected: [] };
    for (const r of reqItems) g[r.status]?.push(r);
    return g;
  }, [reqItems]);

  /* ========= SUGGEST / CONFIRM / REQUEST ========= */

  // Fetch suggested lesson slots from backend
  const suggest = async () => {
    setErr("");
    if (!teacherId || !studentId) {
      setErr("Please select both Teacher and Student.");
      return;
    }
    setLoading(true);
    try {
      const { data } = await suggestLessons({
        teacherId,
        studentId,
        durationMinutes,
        maxSuggestions,
        stepMinutes,
        bufferMinutes,
        days,
        algorithm,
        ...(from ? { from } : {}), // only include if set
      });
      setSuggestions(data?.suggestions || []);
    } catch (e) {
      setErr(
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          e?.message ||
          "Failed to get suggestions"
      );
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  // Teacher/Admin can confirm a slot → creates actual lesson
  const confirm = async (startISO) => {
    setErr("");
    try {
      const { data } = await createLesson({
        title,
        teacherId,
        studentId,
        date: startISO,
        duration: durationMinutes,
      });
      alert("Booked: " + new Date(data.date).toLocaleString());
    } catch (e) {
      setErr(
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          "Failed to book lesson"
      );
      console.error(e);
    }
  };

  // Student requests a slot → goes to teacher for approval
  const requestIt = async (startISO) => {
    setErr("");
    try {
      await createRequest({
        teacherId,
        studentId: studentId || undefined,
        title,
        start: startISO,
        duration: durationMinutes,
      });
      alert("Request sent to teacher ✔️");
      loadMyRequests(); // refresh requests list
    } catch (e) {
      setErr(e?.response?.data?.message || "Failed to create request");
      console.error(e);
    }
  };

  /* ========= UI ========= */
  return (
    <Container maxWidth="md" sx={{ py: 3 }}>
      <Typography variant="h5" sx={{ mb: 2, fontWeight: 600 }}>
        Suggest & Book Lesson
      </Typography>

      <Paper variant="outlined" sx={{ p: 2 }}>
        {/* ------------------ BASIC FORM ------------------ */}
        <Grid container spacing={2}>
          {/* Student role: must choose Teacher */}
          {role !== "teacher" && (
            <Grid item xs={12} md={6}>
              <FormControl fullWidth size="small">
                <InputLabel id="teacher-select-label">Teacher</InputLabel>
                <Select
                  labelId="teacher-select-label"
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                >
                  {teachers.map((t) => (
                    <MenuItem key={t._id} value={t._id}>
                      {t.name || t.email}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          )}

          {/* Teacher role: must choose Student */}
          {role !== "student" && (
            <Grid item xs={12} md={6}>
              <FormControl fullWidth size="small">
                <InputLabel id="student-select-label">Student</InputLabel>
                <Select
                  labelId="student-select-label"
                  value={studentId}
                  onChange={(e) => setStudentId(e.target.value)}
                >
                  {students.map((s) => (
                    <MenuItem key={s._id} value={s._id}>
                      {s.name || s.email}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          )}

          {/* Title & Duration fields */}
          <Grid item xs={12} md={8}>
            <TextField
              label="Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              fullWidth
              size="small"
            />
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              label="Duration (minutes)"
              type="number"
              inputProps={{ min: 15, step: 15 }}
              value={durationMinutes}
              onChange={(e) =>
                setDurationMinutes(parseInt(e.target.value || "60", 10))
              }
              fullWidth
              size="small"
            />
          </Grid>
        </Grid>

        {/* ------------------ ADVANCED OPTIONS TOGGLE ------------------ */}
        <Box
          sx={{
            mt: 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Divider sx={{ flex: 1, mr: 1 }}>
            <Chip label="Advanced options" />
          </Divider>
          <IconButton
            size="small"
            onClick={() => setOpenAdvanced((o) => !o)}
            aria-label="toggle advanced"
          >
            {openAdvanced ? <ExpandLessIcon /> : <ExpandMoreIcon />}
          </IconButton>
        </Box>

        {/* ------------------ ADVANCED OPTIONS FORM ------------------ */}
        <Collapse in={openAdvanced} unmountOnExit>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            {/* Algorithm selector */}
            <Grid item xs={12} sm={6} md={4}>
              <FormControl fullWidth size="small">
                <InputLabel id="algo-label">Algorithm</InputLabel>
                <Select
                  labelId="algo-label"
                  value={algorithm}
                  onChange={(e) => setAlgorithm(e.target.value)}
                >
                  <MenuItem value="greedy">Greedy</MenuItem>
                  <MenuItem value="backtracking">Backtracking</MenuItem>
                </Select>
              </FormControl>
            </Grid>

            {/* Max suggestions */}
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                label="Max suggestions"
                type="number"
                inputProps={{ min: 1, max: 20 }}
                value={maxSuggestions}
                onChange={(e) =>
                  setMaxSuggestions(parseInt(e.target.value || "5", 10))
                }
                fullWidth
                size="small"
              />
            </Grid>

            {/* Step size */}
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                label="Step (minutes)"
                type="number"
                inputProps={{ min: 5, step: 5 }}
                value={stepMinutes}
                onChange={(e) =>
                  setStepMinutes(parseInt(e.target.value || "30", 10))
                }
                fullWidth
                size="small"
              />
            </Grid>

            {/* Buffer */}
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                label="Buffer (minutes)"
                type="number"
                inputProps={{ min: 0, step: 5 }}
                value={bufferMinutes}
                onChange={(e) =>
                  setBufferMinutes(parseInt(e.target.value || "10", 10))
                }
                fullWidth
                size="small"
              />
            </Grid>

            {/* Days to search */}
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                label="Days to search"
                type="number"
                inputProps={{ min: 1, max: 60 }}
                value={days}
                onChange={(e) => setDays(parseInt(e.target.value || "7", 10))}
                fullWidth
                size="small"
              />
            </Grid>

            {/* From date */}
            <Grid item xs={12} sm={6} md={4}>
              <TextField
                label="From (ISO, optional)"
                placeholder="2025-08-11T00:00:00.000Z"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                fullWidth
                size="small"
              />
            </Grid>
          </Grid>
        </Collapse>

        {/* ------------------ ACTIONS ------------------ */}
        <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
          <Button
            variant="contained"
            onClick={suggest}
            disabled={loading}
            startIcon={loading ? <CircularProgress size={18} /> : null}
          >
            {loading ? "Finding…" : "Find Suggestions"}
          </Button>
          <Button
            variant="outlined"
            onClick={() => {
              setSuggestions([]);
              setErr("");
            }}
          >
            Clear
          </Button>
        </Stack>

        {/* ------------------ ERROR DISPLAY ------------------ */}
        <Collapse in={!!err} unmountOnExit>
          <Alert severity="error" sx={{ mt: 2 }} onClose={() => setErr("")}>
            {err}
          </Alert>
        </Collapse>

        {/* ------------------ SUGGESTIONS LIST ------------------ */}
        <Box sx={{ mt: 2 }}>
          {suggestions.length === 0 && !loading ? (
            <Typography variant="body2" sx={{ opacity: 0.7 }}>
              No suggestions yet. Try widening the search.
            </Typography>
          ) : (
            <Stack spacing={1}>
              {suggestions.map((s, i) => (
                <Paper
                  key={`${s.start}-${i}`}
                  variant="outlined"
                  sx={{
                    p: 1.5,
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "1fr auto" },
                    alignItems: "center",
                    gap: 1,
                  }}
                >
                  {/* Slot info */}
                  <Typography>
                    {new Date(s.start).toLocaleString()} —{" "}
                    {new Date(s.end).toLocaleString()}
                  </Typography>

                  {/* Confirm/Request actions */}
                  <Stack direction="row" spacing={1} justifyContent="flex-end">
                    {(role === "teacher" || role === "admin") && (
                      <Button
                        size="small"
                        variant="contained"
                        onClick={() => confirm(s.start)}
                      >
                        Confirm
                      </Button>
                    )}
                    <Button
                      size="small"
                      variant="outlined"
                      onClick={() => requestIt(s.start)}
                    >
                      Request
                    </Button>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </Box>
      </Paper>

      {/* ------------------ MY REQUESTS (student only) ------------------ */}
      {role === "student" && (
        <Paper variant="outlined" sx={{ p: 2, mt: 3 }}>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mb: 1 }}
          >
            <Typography variant="h6">My Requests</Typography>
            {/* Status chips + refresh */}
            <Stack direction="row" spacing={1} alignItems="center">
              <Chip label={`Pending: ${reqCounts.pending || 0}`} size="small" />
              <Chip
                label={`Approved: ${reqCounts.approved || 0}`}
                size="small"
              />
              <Chip
                label={`Rejected: ${reqCounts.rejected || 0}`}
                size="small"
              />
              <Button
                size="small"
                onClick={loadMyRequests}
                disabled={reqLoading}
              >
                {reqLoading ? "Loading…" : "Refresh"}
              </Button>
            </Stack>
          </Stack>

          {/* Requests grouped by status */}
          {reqItems.length === 0 ? (
            <Typography variant="body2" sx={{ opacity: 0.7 }}>
              You have no requests yet.
            </Typography>
          ) : (
            <Stack spacing={1}>
              {["pending", "approved", "rejected"].map((status) =>
                grouped[status].length ? (
                  <Box key={status}>
                    <Typography
                      variant="subtitle2"
                      sx={{ mt: 1, mb: 0.5, opacity: 0.85 }}
                    >
                      {status[0].toUpperCase() + status.slice(1)}
                    </Typography>
                    <Stack spacing={1}>
                      {grouped[status].map((r) => (
                        <Paper
                          key={r._id}
                          variant="outlined"
                          sx={{
                            p: 1.25,
                            display: "grid",
                            gridTemplateColumns: "1fr auto",
                            gap: 1,
                          }}
                        >
                          <div>
                            <Typography sx={{ fontWeight: 600 }}>
                              {r.title || "Lesson request"}
                            </Typography>
                            <Typography variant="body2" sx={{ mt: 0.3 }}>
                              {new Date(r.start).toLocaleString()} •{" "}
                              <b>Duration:</b> {r.duration}m
                            </Typography>
                            <Typography variant="body2" sx={{ mt: 0.3 }}>
                              <b>Teacher:</b>{" "}
                              {r.teacherId?.name ||
                                r.teacherId?.email ||
                                "—"}
                            </Typography>
                          </div>
                          <Chip label={status} size="small" />
                        </Paper>
                      ))}
                    </Stack>
                  </Box>
                ) : null
              )}
            </Stack>
          )}
        </Paper>
      )}
    </Container>
  );
}
