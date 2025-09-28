// client/src/pages/Availability.jsx
// ==============================
// Availability Page
// ------------------------------
// Purpose:
//   - Lets teachers (and admins) manage availability for lessons.
//   - Supports two types of availability:
//       1. Exceptions: one-off custom slots (specific dates/times).
//       2. Weekly rules: recurring weekly time ranges.
//   - Students do not use this page (mainly for teachers & admins).
//   - Admins can also view/manage availability for other users.
// Features:
//   - Load profile to determine current user and role.
//   - Fetch/save availability (own or others if admin).
//   - Add/remove one-off slots.
//   - Add/remove recurring weekly rules.
//   - Show alerts for errors, success, or missing data.
// ==============================

import { useEffect, useState, useCallback, useMemo } from "react";
import {
  Box,
  Paper,
  Stack,
  Typography,
  TextField,
  Button,
  IconButton,
  List,
  ListItem,
  ListItemText,
  Divider,
  Alert,
  Grid,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import {
  getMyAvailability,
  getAvailability,
  saveMyAvailability,
} from "../api/availability";
import axios from "axios";

/* ========= Helpers ========= */
// Convert Date → "YYYY-MM-DDTHH:mm" string for datetime-local input
function toLocal(d = new Date()) {
  const pad = (n) => n.toString().padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}
// Normalize to start-of-day (00:00) for grouping exceptions
function normalizeLocalDay(d) {
  const x = new Date(d);
  return new Date(x.getFullYear(), x.getMonth(), x.getDate(), 0, 0, 0, 0);
}

// Day-of-week options for weekly rules
const DAYS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

export default function Availability() {
  /* ========= Identity ========= */
  const [myId, setMyId] = useState("");               // current user’s id
  const [role, setRole] = useState("");               // current user’s role
  const [editingUserId, setEditingUserId] = useState(""); // id of user being edited (for admin)

  /* ========= Exceptions (one-off slots) ========= */
  const [slots, setSlots] = useState([]);             // array of {start, end}
  const [start, setStart] = useState(toLocal());      // datetime-local start value
  const [end, setEnd] = useState(toLocal(new Date(Date.now() + 3600 * 1000))); // default +1h

  /* ========= Weekly rules (recurring) ========= */
  const [weeklyRules, setWeeklyRules] = useState([]); // array of {day, start, end}
  const [day, setDay] = useState(1);                  // default Monday
  const [wStart, setWStart] = useState("09:00");
  const [wEnd, setWEnd] = useState("17:00");

  /* ========= UI state ========= */
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [users, setUsers] = useState([]);             // list of users (admin only)
  const token = localStorage.getItem("token");

  /* ========= Load profile ========= */
  useEffect(() => {
    if (!token) return;
    axios
      .get("http://localhost:5000/api/profile", {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => {
        const u = res.data || {};
        const id = u._id || u.id || u.userId || "";
        setMyId(id);
        setRole(u.role || "");
        setEditingUserId(id); // default editing self
      })
      .catch((err) => {
        console.error("Failed to load profile:", err?.response?.data || err.message);
        setError("Failed to load profile.");
      });
  }, [token]);

  /* ========= Admin: list all users ========= */
  useEffect(() => {
    if (role !== "admin" || !token) return;
    axios
      .get("http://localhost:5000/api/users", {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((res) => setUsers(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, [role, token]);

  /* ========= Load availability ========= */
  const loadAvailability = useCallback(
    async (uid) => {
      if (!uid) return;
      setLoading(true);
      setError("");
      try {
        // Own vs other’s availability
        const res =
          uid === myId ? await getMyAvailability() : await getAvailability(uid);

        const doc = res.data || {};

        // Flatten exception slots into single list
        const arr = (doc.exceptions || []).flatMap((ex) =>
          (ex.slots || []).map((s) => ({ start: s.start, end: s.end }))
        );
        arr.sort((a, b) => new Date(a.start) - new Date(b.start));
        setSlots(arr);

        // Weekly rules
        setWeeklyRules(doc.weeklyRules || []);
      } catch (err) {
        console.error(err);
        setError("Failed to load availability.");
        setSlots([]);
        setWeeklyRules([]);
      } finally {
        setLoading(false);
      }
    },
    [myId]
  );

  // Load whenever editingUserId changes
  useEffect(() => {
    if (editingUserId) loadAvailability(editingUserId);
  }, [editingUserId, loadAvailability]);

  /* ========= Local actions ========= */
  // Add one-off slot
  const addSlot = () => {
    setError("");
    if (!start || !end) return;
    const s = new Date(start);
    const e = new Date(end);
    if (isNaN(s) || isNaN(e)) return setError("Invalid date/time.");
    if (e <= s) return setError("End must be after start.");

    const newSlot = { start: s.toISOString(), end: e.toISOString() };
    const next = [...slots, newSlot].sort(
      (a, b) => new Date(a.start) - new Date(b.start)
    );
    setSlots(next);

    // Reset start/end to follow the new slot
    setStart(end);
    setEnd(toLocal(new Date(e.getTime() + 3600 * 1000)));
  };
  // Remove one-off slot
  const removeSlot = (slot) => {
    setSlots((prev) =>
      prev.filter((s) => !(s.start === slot.start && s.end === slot.end))
    );
  };

  // Add weekly rule
  const addWeeklyRule = () => {
    if (!day && !wStart && !wEnd) return;
    setWeeklyRules((prev) => [...prev, { day, start: wStart, end: wEnd }]);
  };
  // Remove weekly rule
  const removeWeeklyRule = (i) => {
    setWeeklyRules((prev) => prev.filter((_, idx) => idx !== i));
  };

  // Check if saving someone else’s availability (admin only)
  const savingOthers = useMemo(
    () => editingUserId && myId && editingUserId !== myId,
    [editingUserId, myId]
  );

  // Save availability
  const save = async () => {
    setSaving(true);
    setError("");
    try {
      if (savingOthers) {
        // not implemented for admins yet
        setError("Saving others’ availability isn’t enabled yet.");
      } else {
        // Group exception slots by day
        const map = new Map();
        for (const s of slots) {
          const day = normalizeLocalDay(new Date(s.start));
          const key = day.getTime();
          if (!map.has(key)) map.set(key, { date: day, slots: [] });
          map.get(key).slots.push({
            start: new Date(s.start),
            end: new Date(s.end),
          });
        }
        const exceptions = [...map.values()].map((e) => ({
          date: e.date,
          slots: e.slots,
        }));

        await saveMyAvailability({ weeklyRules, exceptions });
      }
    } catch (e) {
      console.error(e);
      setError("Failed to save availability.");
    } finally {
      setSaving(false);
    }
  };

  /* ========= UI ========= */
  return (
    <Box>
      {/* Header with counts + refresh */}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ mb: 2 }}
      >
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="h5">Availability</Typography>
          <Chip label={`${slots.length} slots`} size="small" />
          <Chip label={`${weeklyRules.length} weekly rules`} size="small" />
        </Stack>
        <Button
          variant="outlined"
          size="small"
          onClick={() => loadAvailability(editingUserId)}
        >
          Refresh
        </Button>
      </Stack>

      {/* Admin: user picker dropdown */}
      {role === "admin" && (
        <Paper sx={{ p: 2, mb: 2 }}>
          <FormControl size="small" fullWidth>
            <InputLabel id="user-picker-label">Pick user</InputLabel>
            <Select
              labelId="user-picker-label"
              value={editingUserId}
              onChange={(e) => setEditingUserId(e.target.value)}
            >
              {users.map((u) => (
                <MenuItem key={u._id} value={u._id}>
                  {u.name || u.email} ({u.role})
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        </Paper>
      )}

      {/* One-off slots section */}
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6">Exceptions (one-off slots)</Typography>
        <Grid container spacing={2} alignItems="center" sx={{ mt: 1 }}>
          <Grid item xs={12} md={4}>
            <TextField
              label="Start"
              type="datetime-local"
              size="small"
              fullWidth
              value={start}
              onChange={(e) => setStart(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              label="End"
              type="datetime-local"
              size="small"
              fullWidth
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              InputLabelProps={{ shrink: true }}
            />
          </Grid>
          <Grid item xs={12} md={4}>
            <Button variant="contained" onClick={addSlot}>
              Add Slot
            </Button>
          </Grid>
        </Grid>
        <Divider sx={{ my: 2 }} />
        {slots.length === 0 ? (
          <Typography>No slots yet.</Typography>
        ) : (
          <List dense>
            {slots.map((s) => (
              <ListItem
                key={`${s.start}|${s.end}`}
                secondaryAction={
                  <IconButton onClick={() => removeSlot(s)}>
                    <DeleteIcon />
                  </IconButton>
                }
              >
                <ListItemText
                  primary={`${new Date(s.start).toLocaleString()} — ${new Date(
                    s.end
                  ).toLocaleString()}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </Paper>

      {/* Weekly rules section */}
      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6">Weekly Rules (recurring)</Typography>
        <Grid container spacing={2} alignItems="center" sx={{ mt: 1 }}>
          <Grid item xs={12} md={4}>
            <FormControl fullWidth size="small">
              <InputLabel id="day-label">Day</InputLabel>
              <Select
                labelId="day-label"
                value={day}
                onChange={(e) => setDay(Number(e.target.value))}
              >
                {DAYS.map((d) => (
                  <MenuItem key={d.value} value={d.value}>
                    {d.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField
              label="Start time"
              type="time"
              size="small"
              fullWidth
              value={wStart}
              onChange={(e) => setWStart(e.target.value)}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <TextField
              label="End time"
              type="time"
              size="small"
              fullWidth
              value={wEnd}
              onChange={(e) => setWEnd(e.target.value)}
            />
          </Grid>
          <Grid item xs={12} md={2}>
            <Button variant="contained" onClick={addWeeklyRule}>
              Add Rule
            </Button>
          </Grid>
        </Grid>
        <Divider sx={{ my: 2 }} />
        {weeklyRules.length === 0 ? (
          <Typography>No weekly rules yet.</Typography>
        ) : (
          <List dense>
            {weeklyRules.map((r, i) => (
              <ListItem
                key={i}
                secondaryAction={
                  <IconButton onClick={() => removeWeeklyRule(i)}>
                    <DeleteIcon />
                  </IconButton>
                }
              >
                <ListItemText
                  primary={`${DAYS.find((d) => d.value === r.day)?.label || r.day
                    }: ${r.start} - ${r.end}`}
                />
              </ListItem>
            ))}
          </List>
        )}
      </Paper>

      {/* Save button */}
      <Button
        variant="contained"
        onClick={save}
        disabled={saving || savingOthers}
      >
        {saving ? "Saving…" : "Save All"}
      </Button>

      {/* Error alert */}
      {error && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {error}
        </Alert>
      )}
    </Box>
  );
}
