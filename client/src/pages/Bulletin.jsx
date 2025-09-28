// client/src/pages/Bulletin.jsx
// ==============================
// Bulletin Page
// ------------------------------
// Purpose:
//   - Displays announcements published by admins.
//   - Fetches announcements from the backend on mount.
//   - Shows title, publish date, and body of each announcement.
// Features:
//   - Authenticated GET request to `/announcements` API.
//   - Lists all announcements in reverse chronological order (API dependent).
//   - Simple, read-only page for students/teachers to stay informed.
// ==============================

import { useEffect, useState } from "react";
import { Box, Paper, Typography, Divider } from "@mui/material";
import axios from "axios";

// Base API URL — from env var if available, else fallback
const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function Bulletin() {
  /* ========= State ========= */
  const [items, setItems] = useState([]); // list of announcements

  /* ========= Load announcements ========= */
  useEffect(() => {
    axios
      .get(`${API}/announcements`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      })
      .then((res) => setItems(res.data)) // success → save announcements
      .catch((err) => {
        console.error("Failed to load announcements:", err);
        setItems([]); // fallback to empty list
      });
  }, []);

  /* ========= UI ========= */
  return (
    <Box sx={{ maxWidth: 800, m: "2rem auto" }}>
      {/* Page title */}
      <Typography variant="h5" sx={{ mb: 2 }}>
        Announcements
      </Typography>

      {/* Loop over announcements */}
      {items.map((a) => (
        <Paper key={a._id} sx={{ p: 2, mb: 2 }}>
          {/* Title */}
          <Typography variant="h6">{a.title}</Typography>

          {/* Publish date */}
          <Typography variant="body2" sx={{ opacity: 0.7 }}>
            {new Date(a.publishAt).toLocaleString()}
          </Typography>

          <Divider sx={{ my: 1 }} />

          {/* Body */}
          <Typography>{a.body}</Typography>
        </Paper>
      ))}
    </Box>
  );
}
