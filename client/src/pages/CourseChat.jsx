// client/src/pages/CourseChat.jsx
// ==============================
// Course Chat Page
// ------------------------------
// Purpose:
//   - Real-time group chat for a specific course.
//   - All users enrolled in the course (students, teacher) share a single room.
// Features:
//   - Room id format: `course:{courseId}` (ensures all participants join same room).
//   - Loads historical messages from REST API (`/messages/:roomId`).
//   - Subscribes to live messages via Socket.IO.
//   - Auto-scrolls to latest message when new ones arrive.
//   - Provides input box + send button (Enter key supported).
// ==============================

import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { useParams } from "react-router-dom";
import { getSocket } from "../socket";
import {
  Box,
  Typography,
  Paper,
  TextField,
  IconButton,
  Stack,
  Divider,
} from "@mui/material";
import SendIcon from "@mui/icons-material/Send";

// ===== API base URL =====
const API = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/$/, "");

export default function CourseChat() {
  const { courseId } = useParams();                 // course id from URL
  const token = localStorage.getItem("token");      // auth token
  const myId = localStorage.getItem("userId");      // current user id (saved at login)

  // Generate stable room id (memoized so it doesn't recreate on rerender)
  const roomId = useMemo(() => `course:${courseId}`, [courseId]);

  /* ========= State ========= */
  const [messages, setMessages] = useState([]); // chat history
  const [text, setText] = useState("");         // composer input
  const viewportRef = useRef(null);             // ref for scroll-to-bottom

  /* ========= Helpers ========= */
  const getSenderId = (m) => String(m.from?._id || m.from);
  const getSenderName = (m) => m.fromName || m.from?.name || getSenderId(m);

  /* ========= Load history + subscribe to socket ========= */
  useEffect(() => {
    let active = true;

    // --- 1) Fetch past messages via REST ---
    (async () => {
      try {
        const { data } = await axios.get(`${API}/messages/${roomId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (active) setMessages(Array.isArray(data) ? data : []);
      } catch {
        /* ignore on fail, keep empty */
      }
    })();

    // --- 2) Join room and listen for new messages ---
    const socket = getSocket();
    socket.emit("joinRoom", { roomId });

    const onMsg = (msg) => {
      if (msg?.roomId === roomId) {
        setMessages((prev) => [...prev, msg]);
      }
    };
    socket.on("message", onMsg);

    // cleanup when unmount
    return () => {
      active = false;
      socket.off("message", onMsg);
    };
  }, [roomId, token]);

  /* ========= Auto-scroll when messages change ========= */
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  /* ========= Send message ========= */
  const sendMessage = () => {
    const val = text.trim();
    if (!val) return;
    const socket = getSocket();
    socket.emit("sendMessage", { roomId, text: val });
    setText("");
  };

  /* ========= UI ========= */
  return (
    <Box sx={{ maxWidth: 800, mx: "auto", mt: 4 }}>
      {/* Page heading */}
      <Typography variant="h5" gutterBottom>
        Course Chat
      </Typography>

      {/* Main chat container */}
      <Paper
        variant="outlined"
        sx={{
          height: { xs: 380, sm: 460 },
          display: "flex",
          flexDirection: "column",
          mb: 2,
        }}
      >
        {/* === Messages viewport === */}
        <Box
          ref={viewportRef}
          sx={{
            flex: 1,
            overflowY: "auto",
            p: 2,
            display: "flex",
            flexDirection: "column",
            gap: 1,
          }}
        >
          {messages.length === 0 ? (
            <Typography variant="body2" color="text.secondary">
              No messages yet.
            </Typography>
          ) : (
            messages.map((m, idx) => {
              const mine = getSenderId(m) === String(myId);
              return (
                <Box
                  key={idx}
                  sx={{
                    display: "flex",
                    justifyContent: mine ? "flex-end" : "flex-start",
                  }}
                >
                  <Box
                    sx={{
                      maxWidth: "75%",
                      px: 1.25,
                      py: 1,
                      borderRadius: 2,
                      bgcolor: mine ? "primary.main" : "grey.200",
                      color: mine ? "primary.contrastText" : "text.primary",
                    }}
                  >
                    {/* sender name */}
                    <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.25 }}>
                      {getSenderName(m)}
                    </Typography>
                    {/* message text */}
                    <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                      {m.text}
                    </Typography>
                  </Box>
                </Box>
              );
            })
          )}
        </Box>

        <Divider />

        {/* === Composer === */}
        <Box sx={{ p: 1 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <TextField
              fullWidth
              size="small"
              placeholder="Type a message..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
            />
            <IconButton color="primary" onClick={sendMessage} aria-label="send">
              <SendIcon />
            </IconButton>
          </Stack>
        </Box>
      </Paper>
    </Box>
  );
}
