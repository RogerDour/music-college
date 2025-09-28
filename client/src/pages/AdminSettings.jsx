// client/src/pages/AdminSettings.jsx
// ==============================
// Admin Settings Page
// ------------------------------
// Purpose:
//   - Allows an admin to configure *global opening hours* and *days of operation*.
//   - The settings are fetched from the backend (`getHours`) on load.
//   - Admin can toggle days open/closed and set numeric open/close times.
//   - Updated settings are sent back to the server via `updateHours`.
// Features:
//   - Fetch current settings on mount
//   - Edit open/close hours (0–23, 24-hour format)
//   - Toggle which days of the week are active
//   - Save changes to backend
//   - Shows error/success feedback with alerts
// ==============================

import { useEffect, useState } from "react";
import {
  Box,
  Stack,
  Paper,
  Typography,
  Chip,
  Button,
  TextField,
  Alert,
} from "@mui/material";
import { getHours, updateHours } from "../api/settings";

// Labels for the 7 days of the week (used for toggle Chips)
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function AdminSettings() {
  /* ========= STATE ========= */
  const [form, setForm] = useState({
    openHour: 9,                     // Default open time (9 AM)
    closeHour: 21,                   // Default close time (9 PM)
    daysOpen: [0, 1, 2, 3, 4, 5, 6], // Days of week open (0 = Sunday ... 6 = Saturday)
  });
  const [loading, setLoading] = useState(true);   // True while fetching settings
  const [saving, setSaving] = useState(false);    // True while saving settings
  const [err, setErr] = useState("");             // Error message (for <Alert>)
  const [ok, setOk] = useState("");               // Success message (for <Alert>)

  /* ========= FETCH INITIAL SETTINGS ========= */
  useEffect(() => {
    (async () => {
      setLoading(true);
      setErr("");
      setOk("");
      try {
        // Load saved settings from backend
        const data = await getHours();
        if (data)
          setForm({
            // Convert to numbers (fallback if missing)
            openHour: Number(data.openHour ?? 9),
            closeHour: Number(data.closeHour ?? 21),
            daysOpen: Array.isArray(data.daysOpen)
              ? data.daysOpen
              : [0, 1, 2, 3, 4, 5, 6], // fallback: all days open
          });
      } catch {
        setErr("Failed to load settings");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  /* ========= TOGGLE DAY LOGIC ========= */
  // Adds/removes a day from the "daysOpen" array
  const toggleDay = (d) =>
    setForm((f) => ({
      ...f,
      daysOpen: f.daysOpen.includes(d)
        ? f.daysOpen.filter((x) => x !== d) // remove if already included
        : [...f.daysOpen, d].sort((a, b) => a - b), // add and keep sorted
    }));

  /* ========= SAVE TO BACKEND ========= */
  const save = async () => {
    setSaving(true);
    setErr("");
    setOk("");
    try {
      await updateHours(form);    // Push updated settings to API
      setOk("Saved!");            // Show success message
    } catch (e) {
      // Prefer backend error message if available
      setErr(e?.response?.data?.error || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  /* ========= UI ========= */
  return (
    <Box sx={{ p: 4, pt: 10 }}>
      {/* Page heading */}
      <Typography variant="h4" sx={{ mb: 2 }}>
        Global Hours
      </Typography>

      {/* Error alert */}
      {err && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {err}
        </Alert>
      )}

      {/* Success alert */}
      {ok && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {ok}
        </Alert>
      )}

      {/* Main settings card */}
      <Paper variant="outlined" sx={{ p: 2, opacity: loading ? 0.6 : 1 }}>
        <Stack spacing={2}>
          {/* Input fields for open/close hours */}
          <Stack direction="row" spacing={2}>
            <TextField
              type="number"
              label="Open hour (0–23)"
              inputProps={{ min: 0, max: 23 }}
              value={form.openHour}
              onChange={(e) =>
                setForm((f) => ({ ...f, openHour: Number(e.target.value) }))
              }
              sx={{ maxWidth: 220 }}
            />
            <TextField
              type="number"
              label="Close hour (0–23)"
              inputProps={{ min: 0, max: 23 }}
              value={form.closeHour}
              onChange={(e) =>
                setForm((f) => ({ ...f, closeHour: Number(e.target.value) }))
              }
              sx={{ maxWidth: 220 }}
            />
          </Stack>

          {/* Toggle chips for each day of the week */}
          <Stack spacing={1}>
            <Typography variant="subtitle2">Days open</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap">
              {DAY_LABELS.map((lbl, d) => {
                const on = form.daysOpen.includes(d); // is this day active?
                return (
                  <Chip
                    key={d}
                    label={lbl}
                    color={on ? "primary" : "default"}
                    variant={on ? "filled" : "outlined"}
                    onClick={() => toggleDay(d)} // click = toggle
                    sx={{ mr: 1, mb: 1 }}
                  />
                );
              })}
            </Stack>
          </Stack>

          {/* Save button */}
          <Stack direction="row" spacing={1}>
            <Button variant="contained" onClick={save} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
