// client/src/pages/Profile.jsx
// -----------------------------------------------------------------------------
// Profile page
// - Fetches current user profile from backend
// - Allows updating name, email, and password
// - Supports avatar upload with instant preview
// -----------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import {
  Box,
  Paper,
  Stack,
  TextField,
  Button,
  Avatar,
  Chip,
  Typography,
} from "@mui/material";
import axios from "axios";

// Base API URL (fallback: localhost:5000/api)
const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

// Helper: strip trailing "/api" from API base to get host root (for file URLs)
const hostFromApi = (u) => u.replace(/\/api\/?$/, "");

export default function Profile() {
  const HOST = useMemo(() => hostFromApi(API), []);

  // ---------------- State ----------------
  const [me, setMe] = useState(null);      // full profile object from server
  const [name, setName] = useState("");    // editable name
  const [email, setEmail] = useState("");  // editable email
  const [password, setPassword] = useState(""); // editable password
  const [avatarFile, setAvatarFile] = useState(null); // local selected file
  const [avatarPath, setAvatarPath] = useState("");   // uploaded path (/uploads/...)

  // Memoized headers with JWT token
  const auth = useMemo(
    () => ({ headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } }),
    []
  );

  // ---------------- Load profile ----------------
  useEffect(() => {
    (async () => {
      try {
        const r = await axios.get(`${API}/profile`, auth);
        setMe(r.data);
        setName(r.data?.name || "");
        setEmail(r.data?.email || "");
        setAvatarPath(r.data?.avatar || "");
      } catch (e) {
        console.error("load profile failed", e);
      }
    })();
  }, [auth]);

  // ---------------- Save profile ----------------
  const onSave = async () => {
    try {
      await axios.put(
        `${API}/profile`,
        { name, email, password: password || undefined }, // don’t send empty password
        auth,
      );
      setPassword(""); // clear password field
      alert("Saved");
    } catch (e) {
      alert(e?.response?.data?.error || "Save failed");
    }
  };

  // ---------------- Avatar upload ----------------
  const onPickAvatar = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setAvatarFile(file); // instant local preview

    try {
      const fd = new FormData();
      fd.append("file", file);

      const r = await axios.post(`${API}/upload/avatar`, fd, {
        ...auth,
        headers: { ...auth.headers, "Content-Type": "multipart/form-data" },
      });

      // Backend returns a relative path (/uploads/avatars/xyz.png)
      setAvatarPath(r.data?.path || "");
      setMe((prev) => ({ ...prev, avatar: r.data?.path || "" }));
    } catch (e) {
      console.error("upload avatar failed", e);
      alert(e?.response?.data?.error || "Upload failed");
    }
  };

  // ---------------- Avatar source ----------------
  // 1. If a new file is picked → preview with URL.createObjectURL
  // 2. Else if avatarPath exists → build URL from HOST
  const avatarSrc = avatarFile
    ? URL.createObjectURL(avatarFile)
    : avatarPath
    ? `${HOST}${avatarPath}`
    : undefined;

  // ---------------- Render ----------------
  return (
    <Box sx={{ p: 2 }}>
      <Typography variant="h5" sx={{ mb: 1 }}>
        Profile{" "}
        {me?.role && <Chip size="small" label={me.role} sx={{ ml: 1 }}/> }
      </Typography>

      <Paper sx={{ p: 2 }}>
        <Stack direction="row" spacing={3} alignItems="flex-start">
          {/* Avatar + file picker */}
          <Stack spacing={1} alignItems="center">
            <Avatar src={avatarSrc} sx={{ width: 96, height: 96 }}>
              {name?.[0]?.toUpperCase?.()}
            </Avatar>
            <Button component="label" size="small" variant="outlined">
              Choose File
              <input
                hidden
                type="file"
                accept="image/*"
                onChange={onPickAvatar}
              />
            </Button>
          </Stack>

          {/* Form fields */}
          <Stack spacing={2} sx={{ flex: 1 }}>
            <Stack direction="row" spacing={2}>
              <TextField
                label="Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                fullWidth
              />
              <TextField
                label="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                fullWidth
              />
              <TextField
                label="Password"
                type="password"
                value={password}
                placeholder="leave blank to keep"
                onChange={(e) => setPassword(e.target.value)}
                fullWidth
              />
            </Stack>

            <Button
              onClick={onSave}
              variant="contained"
              sx={{ alignSelf: "flex-start" }}
            >
              Save
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
