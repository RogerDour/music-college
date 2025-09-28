// client/src/pages/UploadMaterial.jsx
import { useState } from "react";
import {
  Box,
  Paper,
  Stack,
  TextField,
  Button,
  Typography,
} from "@mui/material";
import { uploadMaterial } from "../api/materials";

// API base URL for showing where files will be served from
const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function UploadMaterial() {
  // ====== Form state ======
  const [courseId, setCourseId] = useState(""); // course to attach the material to
  const [title, setTitle] = useState("");       // title/label for the material
  const [notes, setNotes] = useState("");       // optional notes/description
  const [folder, setFolder] = useState("");     // optional folder/subfolder
  const [file, setFile] = useState(null);       // actual file object from <input>
  const [busy, setBusy] = useState(false);      // disable button during upload

  // ====== Submit handler ======
  const onSubmit = async () => {
    // quick validation: required fields
    if (!courseId || !title || !file) {
      return alert("courseId, title and file are required");
    }
    setBusy(true);
    try {
      // Calls the API helper that wraps FormData POST → /api/materials/upload
      await uploadMaterial({ courseId, title, notes, folder, file });

      alert("Uploaded!");

      // Reset form after successful upload
      setTitle("");
      setNotes("");
      setFolder("");
      setFile(null);
    } catch (e) {
      // Show backend error or generic message
      alert(e?.response?.data?.error || e.message);
    } finally {
      setBusy(false);
    }
  };

  // ====== UI ======
  return (
    <Box sx={{ maxWidth: 700, m: "24px auto" }}>
      <Typography variant="h5" sx={{ mb: 2 }}>
        Upload Material
      </Typography>

      <Paper sx={{ p: 2 }}>
        <Stack spacing={2}>
          {/* Course ID to associate the material with */}
          <TextField
            label="Course ID"
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
          />

          {/* Title is required */}
          <TextField
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          {/* Optional folder field */}
          <TextField
            label="Folder (optional)"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="e.g. Unit 1 / Homework"
          />

          {/* Optional notes/description */}
          <TextField
            label="Notes (optional)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            multiline
            minRows={2}
          />

          {/* File upload (MUI-friendly) */}
          <Button
            variant="outlined"
            component="label"
            sx={{ alignSelf: "flex-start" }}
          >
            {file ? file.name : "Choose File"}
            <input
              type="file"
              hidden
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          </Button>

          {/* Upload button */}
          <Button variant="contained" disabled={busy} onClick={onSubmit}>
            {busy ? "Uploading…" : "Upload"}
          </Button>

          {/* Info text about where files live on the server */}
          <Typography variant="caption" sx={{ opacity: 0.7 }}>
            Files are served from {API.replace(/\/api$/, "")}
            /uploads/materials/…
          </Typography>
        </Stack>
      </Paper>
    </Box>
  );
}
