// client/src/pages/Courses.jsx
// -----------------------------------------------------------------------------
// Courses Page
// -----------------------------------------------------------------------------
// Purpose:
//   - Displays all courses in uniform-height cards.
//   - Students: request enroll, unenroll, see enrollment status.
//   - Teachers/Admin: create/edit courses, manage rosters, set capacity.
//   - All: view course details, materials, chat (if approved).
//
// Features:
//   - Fixed-height cards (cover image + clamped description + actions row).
//   - Real-time enrollment updates via Socket.IO.
//   - Role-based rendering for buttons (Enroll, Roster, Edit, etc.).
//   - Roster drawer with status controls.
//   - Edit dialog for course description and cover image.
// -----------------------------------------------------------------------------

import { useEffect, useMemo, useState, useCallback } from "react";
import { io } from "socket.io-client";
import axios from "axios";
import {
  Box,
  Stack,
  Grid,
  Divider,
  Typography,
  Alert,
  Chip,
  Card,
  CardContent,
  CardActions,
  Button,
  TextField,
  Tooltip,
  Drawer,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  CircularProgress,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

import {
  myEnrollments,
  enroll as apiEnroll,
  dropEnrollment as apiDropEnrollment,
  courseRoster as apiCourseRoster,
  updateEnrollmentStatus as apiUpdateEnrollmentStatus,
} from "../api/enrollments";
import { updateCourse, uploadCourseCover } from "../api/courses";

/* ------------------------------ Config ------------------------------------ */
const API = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");
const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";
const API_ORIGIN = API.replace(/\/api$/, "");

// Card layout constants
const CARD_HEIGHT = 420;   // overall card height
const COVER_HEIGHT = 180;  // cover image band height
const DESC_LINES = 3;      // number of description lines shown
const ACTIONS_MIN_H = 52;  // min reserved space for buttons row

/* ------------------------------ Helpers ----------------------------------- */
// Convert relative file path to absolute URL
const toAbsUrl = (p) =>
  !p ? "" : /^https?:\/\//i.test(p) ? p : `${API_ORIGIN}${p.startsWith("/") ? p : "/" + p}`;

// Attach Authorization header if token exists
function authHeaders() {
  const token = localStorage.getItem("token");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// Get enrollment counts for multiple courses
async function countByCourse(courseIds = []) {
  if (!courseIds.length) return {};
  const { data } = await axios.get(`${API}/enrollments/count`, {
    headers: authHeaders(),
    params: { courseIds: courseIds.join(",") },
  });
  return data.counts || {};
}

// Update course capacity in backend
async function updateCapacity(courseId, nextValue) {
  const payload = {
    capacity: nextValue === "" || nextValue === null ? null : Number(nextValue),
  };
  await axios.put(`${API}/courses/${courseId}`, payload, { headers: authHeaders() });
}

/* ----------------------- UI Subcomponents -------------------------------- */
// Cover image section (fixed height, fallback if no cover set)
function Cover({ src, alt }) {
  return (
    <Box
      sx={{
        position: "relative",
        width: "100%",
        height: COVER_HEIGHT,
        bgcolor: src ? "transparent" : "action.hover",
        borderBottom: 1,
        borderColor: "divider",
        overflow: "hidden",
      }}
    >
      {src ? (
        <Box
          component="img"
          src={src}
          alt={alt}
          sx={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }}
        />
      ) : (
        <Stack
          alignItems="center"
          justifyContent="center"
          sx={{ position: "absolute", inset: 0, color: "text.secondary" }}
        >
          <Typography variant="caption">No cover</Typography>
        </Stack>
      )}
    </Box>
  );
}

// Description section (clamped lines, reserved height)
function Description({ text }) {
  return (
    <Typography
      variant="body2"
      sx={{
        mt: 1,
        opacity: text ? 0.9 : 0.6,
        overflow: "hidden",
        display: "-webkit-box",
        WebkitLineClamp: DESC_LINES,
        WebkitBoxOrient: "vertical",
        lineHeight: 1.2,
        minHeight: `${DESC_LINES * 1.2 * 16}px`, // reserves space so card height stays fixed
      }}
    >
      {text || ""}
    </Typography>
  );
}

/* ------------------------------ Main Component ---------------------------- */
export default function Courses() {
  // Identity
  const role = (localStorage.getItem("role") || "student").toLowerCase();
  const myId = localStorage.getItem("userId");
  const canAdd = useMemo(() => role === "admin" || role === "teacher", [role]);

  // Core state
  const [items, setItems] = useState([]);     // list of courses
  const [counts, setCounts] = useState({});   // enrollment counts
  const [enrolled, setEnrolled] = useState({}); // my enrollments map
  const [title, setTitle] = useState("");     // new course title
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");

  // Roster drawer state
  const [rosterOpen, setRosterOpen] = useState(false);
  const [rosterCourse, setRosterCourse] = useState(null);
  const [rosterItems, setRosterItems] = useState([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterErr, setRosterErr] = useState("");

  // Edit dialog state
  const [editOpen, setEditOpen] = useState(false);
  const [editCourse, setEditCourse] = useState(null);
  const [editDesc, setEditDesc] = useState("");
  const [editFile, setEditFile] = useState(null);

  /* ------------------------------ Helpers ------------------------------- */
  // Build map of enrollments by courseId
  const buildEnrollMap = useCallback((arr) => {
    const map = {};
    for (const e of arr || []) {
      const c = e.courseId?._id || e.courseId || e.course || e.course_id;
      if (!c) continue;
      map[String(c)] = {
        enrollmentId: String(e._id || e.id),
        status: String(e.status || "approved"),
      };
    }
    return map;
  }, []);

  /* ------------------------------ Load data ------------------------------ */
  const load = async () => {
    setErr("");
    setLoading(true);
    try {
      // 1) Load courses
      const res = await axios.get(`${API}/courses`, { headers: authHeaders() });
      const list = Array.isArray(res.data) ? res.data : res.data.courses || [];
      setItems(list);

      // 2) Load enrollment counts
      const ids = list.map((c) => c._id || c.id).filter(Boolean);
      setCounts(ids.length ? await countByCourse(ids) : {});

      // 3) If student, load my enrollments
      if (role === "student") {
        try {
          const mine = await myEnrollments();
          setEnrolled(buildEnrollMap(mine));
        } catch {
          setEnrolled({});
        }
      } else {
        setEnrolled({});
      }
    } catch {
      setErr("Failed to load courses.");
    } finally {
      setLoading(false);
    }
  };

  // Initial load on mount
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ----------------------- Live socket updates --------------------------- */
  useEffect(() => {
    const token = localStorage.getItem("token");
    const userId = localStorage.getItem("userId");
    if (!token || !userId) return;

    const s = io(SOCKET_URL, { auth: { token } });
    s.emit("identify", String(userId)); // identify to server

    // Update enrollment status in real-time
    s.on("notify", (n) => {
      if (n?.type === "enrollment_status" && n?.data) {
        const { courseId, enrollmentId, status } = n.data;
        if (!courseId) return;
        setEnrolled((m) => ({
          ...m,
          [String(courseId)]: {
            enrollmentId: String(enrollmentId ?? m[String(courseId)]?.enrollmentId ?? ""),
            status: String(status || "approved"),
          },
        }));
      }
    });

    return () => s.close();
  }, []);

  /* ---------------------- Role-based permissions ------------------------- */
  const canOpenChat = (c) => {
    const id = c._id || c.id;
    const isTeacher = c.teacherId && String(c.teacherId) === String(myId);
    const status = enrolled[id]?.status;
    return role === "admin" || isTeacher || status === "approved";
  };

  const canAccessMaterials = (c) => {
    const id = c._id || c.id;
    const isTeacher = c.teacherId && String(c.teacherId) === String(myId);
    const status = enrolled[id]?.status;
    return role === "admin" || isTeacher || status === "approved";
  };

  /* ------------------------------ Handlers ------------------------------- */
  // Create new course
  const add = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const res = await axios.post(
        `${API}/courses`,
        { title: title.trim() },
        { headers: authHeaders() }
      );
      setItems((prev) => [...prev, res.data]);
      setTitle("");
    } catch (err) {
      setErr(err?.response?.data?.message || "Failed to create course.");
    }
  };

  // Enroll student in a course
  const doEnroll = async (courseId) => {
    try {
      const doc = await apiEnroll(courseId);
      const enrollmentId = String(doc?._id || doc?.id);
      const status = String(doc?.status || "approved");
      setEnrolled((m) => ({ ...m, [courseId]: { enrollmentId, status } }));
      // update counts if approved immediately
      if (status === "approved") {
        const fresh = await countByCourse([courseId]);
        setCounts((prev) => ({ ...prev, ...fresh }));
      }
    } catch (e) {
      alert(e?.response?.data?.message || "Enroll failed");
    }
  };

  // Unenroll student from a course
  const doUnenroll = async (courseId) => {
    try {
      const rec = enrolled[courseId];
      const enrollmentId = rec?.enrollmentId;
      if (!enrollmentId)
        return alert("Missing enrollment id; please refresh and try again.");
      await apiDropEnrollment(enrollmentId);
      setEnrolled((prev) => {
        const next = { ...prev };
        delete next[courseId];
        return next;
      });
      const fresh = await countByCourse([courseId]);
      setCounts((prev) => ({ ...prev, ...fresh }));
    } catch (e) {
      alert(e?.response?.data?.message || "Unenroll failed");
    }
  };

  // Open roster drawer
  const openRoster = async (course) => {
    const id = course._id || course.id;
    const title = course.title || course.name || "(untitled)";
    setRosterCourse({ id, title });
    setRosterOpen(true);
    await loadRoster(id);
  };

  // Load roster data for a course
  const loadRoster = async (courseId) => {
    setRosterLoading(true);
    setRosterErr("");
    try {
      const roster = await apiCourseRoster(courseId);
      setRosterItems(Array.isArray(roster) ? roster : []);
    } catch (e) {
      setRosterErr(
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          "Failed to load roster."
      );
      setRosterItems([]);
    } finally {
      setRosterLoading(false);
    }
  };

  // Change enrollment status in roster
  const changeStatus = async (enrollmentId, status) => {
    try {
      const updated = await apiUpdateEnrollmentStatus(enrollmentId, status);
      setRosterItems((prev) =>
        prev.map((r) =>
          String(r._id) === String(enrollmentId)
            ? { ...r, status: updated?.status || status }
            : r
        )
      );
      if (rosterCourse?.id) {
        const fresh = await countByCourse([rosterCourse.id]);
        setCounts((prev) => ({ ...prev, ...fresh }));
      }
    } catch (e) {
      alert(
        e?.response?.data?.error ||
          e?.response?.data?.message ||
          "Failed to update status"
      );
    }
  };

  // Open edit dialog for a course
  const openEdit = (course) => {
    setEditCourse(course);
    setEditDesc(course.description || "");
    setEditFile(null);
    setEditOpen(true);
  };

  // Save edits (description, cover)
  const saveEdit = async () => {
    if (!editCourse) return;
    let coverUrl = editCourse.coverUrl || "";
    try {
      if (editFile) {
        const up = await uploadCourseCover(editCourse._id || editCourse.id, editFile);
        coverUrl = up?.path || coverUrl;
      }
      const updated = await updateCourse(editCourse._id || editCourse.id, {
        description: editDesc,
        coverUrl,
      });
      setItems((prev) =>
        prev.map((c) =>
          String(c._id || c.id) === String(editCourse._id || editCourse.id)
            ? { ...c, ...updated }
            : c
        )
      );
      setEditOpen(false);
    } catch (e) {
      alert(e?.response?.data?.error || "Update failed");
    }
  };

  /* ------------------------------ Render --------------------------------- */
  return (
    <Box>
      {/* Page header */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="h5">Courses</Typography>
        <Button size="small" variant="outlined" onClick={load} sx={{ textTransform: "none" }}>
          Refresh
        </Button>
      </Stack>

      {/* Error alert */}
      {err && <Alert severity="error" sx={{ mb: 2 }}>{err}</Alert>}

      {/* Add new course form (teacher/admin only) */}
      {canAdd && (
        <Card variant="outlined" sx={{ mb: 3 }}>
          <Box component="form" onSubmit={add}>
            <CardContent>
              <Grid container spacing={2} alignItems="center">
                <Grid item xs={12} md={8}>
                  <TextField
                    label="New course title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    fullWidth
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <Button type="submit" variant="contained" fullWidth sx={{ height: { md: "100%" }, textTransform: "none" }}>
                    Add Course
                  </Button>
                </Grid>
              </Grid>
            </CardContent>
          </Box>
        </Card>
      )}

      {/* Loading / Empty / Courses grid */}
      {loading ? (
        <Stack direction="row" alignItems="center" spacing={1}>
          <CircularProgress size={20} />
          <Typography variant="body2">Loading…</Typography>
        </Stack>
      ) : items.length === 0 ? (
        <Card variant="outlined">
          <CardContent>
            <Typography variant="body1" sx={{ opacity: 0.85 }}>
              No courses yet.
            </Typography>
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2} alignItems="stretch">
          {items.map((c) => {
            /* -------- Each course card -------- */
            const id = c._id || c.id;
            const title = c.title || c.name || "(untitled)";
            const isTeacher = c.teacherId && String(c.teacherId) === String(myId);

            const rec = enrolled[id];
            const status = rec?.status;
            const isApproved = status === "approved";
            const isWaitlisted = status === "waitlisted";

            const approved = counts[id]?.approved ?? 0;
            const cap = c.capacity ?? null;
            const isFull = cap != null && approved >= cap;

            return (
              <Grid item xs={12} md={6} key={id} sx={{ display: "flex" }}>
                <Card
                  variant="outlined"
                  sx={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    height: CARD_HEIGHT,
                    overflow: "hidden",
                  }}
                >
                  {/* Cover image */}
                  <Cover src={c.coverUrl ? toAbsUrl(c.coverUrl) : ""} alt={`${title} cover`} />

                  <CardContent
                    sx={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      justifyContent: "space-between",
                      gap: 1,
                      overflow: "hidden",
                    }}
                  >
                    {/* Title + teacher info + enrollment counts */}
                    <Stack direction="row" alignItems="flex-start" justifyContent="space-between" useFlexGap flexWrap="wrap">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography
                          variant="subtitle1"
                          sx={{
                            fontWeight: 600,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            maxWidth: 360,
                          }}
                          title={title}
                        >
                          {title}
                        </Typography>

                        {/* Course ID */}
                        <Typography
                          variant="caption"
                          sx={{
                            opacity: 0.7,
                            display: "block",
                            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            maxWidth: 360,
                          }}
                          title={id}
                        >
                          {id}
                        </Typography>

                        {/* Teacher info */}
                        {c.teacher?.name && (
                          <Typography variant="caption" sx={{ display: "block", mt: 0.5 }}>
                            Teacher: {c.teacher.name}
                          </Typography>
                        )}
                        {isTeacher && (
                          <Typography variant="caption" sx={{ display: "block", mt: 0.25 }}>
                            (You are the teacher)
                          </Typography>
                        )}
                      </Box>

                      {/* Enrollment counts + status chip */}
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip
                          size="small"
                          label={`${approved}${c.capacity != null ? ` / ${c.capacity}` : ""} approved`}
                        />
                        {role === "student" && status && (
                          <Chip
                            size="small"
                            label={status}
                            color={isApproved ? "success" : isWaitlisted ? "warning" : "default"}
                          />
                        )}
                      </Stack>
                    </Stack>

                    {/* Description */}
                    <Description text={c.description} />

                    {/* Capacity editor (teacher/admin only) */}
                    {(role === "admin" || isTeacher) && (
                      <Box sx={{ mt: 1, minHeight: 28 }}>
                        <Typography component="span" variant="caption" sx={{ mr: 1, opacity: 0.7 }}>
                          Capacity:
                        </Typography>
                        <input
                          type="number"
                          min="0"
                          placeholder="unlimited"
                          value={c.capacity ?? ""}
                          onChange={(e) => {
                            const next = e.target.value;
                            setItems((prev) =>
                              prev.map((x) =>
                                String(x._id || x.id) === String(id)
                                  ? { ...x, capacity: next === "" ? null : Number(next) }
                                  : x
                              )
                            );
                          }}
                          onBlur={(e) => updateCapacity(id, e.target.value)}
                          style={{ width: 100, padding: "4px 6px" }}
                        />
                        <small style={{ marginLeft: 6, opacity: 0.7 }}>leave empty = unlimited</small>
                      </Box>
                    )}
                  </CardContent>

                  {/* Action buttons row */}
                  <CardActions
                    sx={{
                      px: 2,
                      pb: 2,
                      gap: 1,
                      flexWrap: "wrap",
                      mt: "auto",
                      minHeight: ACTIONS_MIN_H,
                      alignItems: "center",
                    }}
                  >
                    {/* Enroll / Unenroll logic for students */}
                    {role !== "admin" && !isTeacher ? (
                      rec ? (
                        isApproved ? (
                          <Button variant="outlined" size="small" sx={{ textTransform: "none" }} onClick={() => doUnenroll(id)}>
                            Unenroll
                          </Button>
                        ) : (
                          <Button variant="outlined" size="small" sx={{ textTransform: "none" }} onClick={() => doUnenroll(id)}>
                            {isWaitlisted ? "Leave waitlist" : "Remove"}
                          </Button>
                        )
                      ) : (
                        <Button variant="contained" size="small" sx={{ textTransform: "none" }} onClick={() => doEnroll(id)}>
                          {isFull ? "Join waitlist" : "Request Enroll"}
                        </Button>
                      )
                    ) : (
                      // Teachers/admin just see disabled marker
                      <Tooltip title={role === "admin" ? "Admin access" : "You teach this course"}>
                        <span>
                          <Button size="small" disabled sx={{ textTransform: "none" }}>
                            {role === "admin" ? "Admin" : "Teacher"}
                          </Button>
                        </span>
                      </Tooltip>
                    )}

                    {/* Materials button */}
                    <Tooltip
                      title={canAccessMaterials(c) ? "Open materials" : "Only approved students, the course teacher, or admin"}
                    >
                      <span>
                        <Button
                          component={RouterLink}
                          to={`/courses/${id}/materials`}
                          variant="outlined"
                          size="small"
                          sx={{ textTransform: "none" }}
                          disabled={!canAccessMaterials(c)}
                        >
                          Materials
                        </Button>
                      </span>
                    </Tooltip>

                    {/* Chat button */}
                    <Tooltip title={canOpenChat(c) ? "Open course chat" : "Chat requires approved enrollment"}>
                      <span>
                        <Button
                          component={RouterLink}
                          to={`/courses/${id}/chat`}
                          variant="outlined"
                          size="small"
                          sx={{ textTransform: "none" }}
                          disabled={!canOpenChat(c)}
                        >
                          Chat
                        </Button>
                      </span>
                    </Tooltip>

                    {/* Teacher/Admin-only actions */}
                    {(role === "admin" || isTeacher) && (
                      <Button size="small" variant="outlined" onClick={() => openRoster(c)} sx={{ textTransform: "none", ml: "auto" }}>
                        Roster
                      </Button>
                    )}

                    {(role === "admin" || isTeacher) && (
                      <Button size="small" variant="outlined" onClick={() => openEdit(c)} sx={{ textTransform: "none" }}>
                        Edit
                      </Button>
                    )}
                  </CardActions>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* ---------------- Roster Drawer ---------------- */}
      <Drawer anchor="right" open={rosterOpen} onClose={() => setRosterOpen(false)}>
        <Box sx={{ width: { xs: 360, sm: 420 }, p: 2 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">Roster</Typography>
            <Stack direction="row" spacing={1}>
              {rosterCourse && (
                <Button size="small" onClick={() => loadRoster(rosterCourse.id)}>Refresh</Button>
              )}
              <Button size="small" onClick={() => setRosterOpen(false)}>Close</Button>
            </Stack>
          </Stack>

          <Typography variant="body2" sx={{ mt: 0.5, opacity: 0.8 }}>
            {rosterCourse?.title}
          </Typography>

          <Divider sx={{ my: 1.5 }} />

          {/* Roster error */}
          {rosterErr && <Alert severity="error" sx={{ mb: 2 }}>{rosterErr}</Alert>}

          {/* Roster loading / empty / list */}
          {rosterLoading ? (
            <Stack direction="row" alignItems="center" spacing={1}>
              <CircularProgress size={18} />
              <Typography variant="body2">Loading roster…</Typography>
            </Stack>
          ) : rosterItems.length === 0 ? (
            <Typography variant="body2" sx={{ opacity: 0.75 }}>No enrollments yet.</Typography>
          ) : (
            <Stack spacing={1}>
              {rosterItems.map((r) => {
                const u = r.userId || {};
                const display = u.name || u.email || r.userId || "(user)";
                return (
                  <Card key={r._id} variant="outlined">
                    <CardContent sx={{ py: 1.25 }}>
                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        useFlexGap
                        flexWrap="wrap"
                        justifyContent="space-between"
                      >
                        {/* User + status chip */}
                        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                          <Typography sx={{ fontWeight: 600 }}>{display}</Typography>
                          <Chip
                            size="small"
                            label={r.status}
                            color={
                              r.status === "approved"
                                ? "success"
                                : r.status === "waitlisted"
                                ? "warning"
                                : "default"
                            }
                          />
                        </Stack>

                        {/* Dropdown to change status */}
                        <FormControl size="small" sx={{ minWidth: 160 }}>
                          <InputLabel id={`status-${r._id}`}>Set status</InputLabel>
                          <Select
                            labelId={`status-${r._id}`}
                            label="Set status"
                            value={r.status}
                            onChange={(e) => changeStatus(r._id, e.target.value)}
                          >
                            <MenuItem value="approved">approved</MenuItem>
                            <MenuItem value="waitlisted">waitlisted</MenuItem>
                            <MenuItem value="rejected">rejected</MenuItem>
                          </Select>
                        </FormControl>
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          )}
        </Box>
      </Drawer>

      {/* ---------------- Edit Dialog ---------------- */}
      <Dialog open={editOpen} onClose={() => setEditOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit course</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ mt: 0.5 }}>
            {/* Edit description */}
            <TextField
              label="Description"
              multiline
              minRows={3}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              fullWidth
            />

            {/* Edit cover image */}
            <Stack direction="row" spacing={1} alignItems="center">
              <Button component="label" variant="outlined" size="small" sx={{ textTransform: "none" }}>
                Choose cover image
                <input type="file" hidden accept="image/*" onChange={(e) => setEditFile(e.target.files?.[0] || null)} />
              </Button>
              <Typography variant="body2" sx={{ opacity: 0.75 }}>
                {editFile ? editFile.name : editCourse?.coverUrl ? "Current image set" : "No image"}
              </Typography>
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={saveEdit}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
