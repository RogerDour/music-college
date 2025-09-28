import { useState } from "react";
import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  MenuItem,
} from "@mui/material";
import axios from "axios";

// ================================
// API base URL
// Uses environment variable if set, otherwise defaults to localhost.
// This way the same code can run in dev/prod with different backends.
// ================================
const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function AdminAnnouncement() {
  // ===== Local state for form inputs =====
  const [title, setTitle] = useState("");        // Announcement title
  const [body, setBody] = useState("");          // Announcement message body
  const [audience, setAudience] = useState("all"); // Target audience: all / students / teachers

  // ===== Function: Save a new announcement =====
  const save = async () => {
    await axios.post(
      `${API}/announcements`,    // POST request to announcements API
      { title, body, audience }, // Payload: data from form state
      {
        headers: {
          Authorization: `Bearer ${localStorage.getItem("token")}`, // JWT auth token from localStorage
        },
      },
    );

    // Reset form inputs after successful submission
    setTitle("");
    setBody("");
    alert("Announcement created"); // Temporary user feedback
  };

  // ===== UI Rendering =====
  return (
    <Box sx={{ maxWidth: 800, m: "2rem auto" }}>
      {/* Page heading */}
      <Typography variant="h5" sx={{ mb: 2 }}>
        Create Announcement
      </Typography>

      {/* Form wrapper */}
      <Paper sx={{ p: 2 }}>
        {/* Title input */}
        <TextField
          fullWidth
          label="Title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          sx={{ mb: 2 }}
        />

        {/* Body input (multiline) */}
        <TextField
          fullWidth
          label="Body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          multiline
          minRows={4}
          sx={{ mb: 2 }}
        />

        {/* Audience dropdown */}
        <TextField
          select
          label="Audience"
          value={audience}
          onChange={(e) => setAudience(e.target.value)}
          sx={{ mb: 2 }}
        >
          <MenuItem value="all">All</MenuItem>
          <MenuItem value="students">Students</MenuItem>
          <MenuItem value="teachers">Teachers</MenuItem>
        </TextField>

        {/* Submit button */}
        <Button variant="contained" onClick={save}>
          Publish
        </Button>
      </Paper>
    </Box>
  );
}
