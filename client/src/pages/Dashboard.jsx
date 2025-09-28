// client/src/pages/Dashboard.jsx
// -----------------------------------------------------------------------------
// Dashboard page
// - Shows a role-specific greeting (Admin / Teacher / Student)
// - Fetches dashboard message from backend (auth/{role}-dashboard)
// - Displays KPIs (upcoming lessons, unread notifications)
// - Provides quick-action shortcuts depending on role
// -----------------------------------------------------------------------------

import { useEffect, useState, useMemo } from "react";
import {
  Typography,
  Stack,
  Card,
  CardContent,
  Alert,
  CircularProgress,
  Grid,
  Button,
  Box,
  Divider,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import http from "../utils/axios"; // axios singleton with interceptor
import { listNotifications } from "../api/notifications";
import { getMyLessons } from "../api/lessons";

export default function Dashboard() {
  /* ---------------- Identity / Role ------------------------------------- */
  const role = (localStorage.getItem("role") || "student").toLowerCase();
  const roleTitle = role.charAt(0).toUpperCase() + role.slice(1); // Capitalize

  /* ---------------- Page state ------------------------------------------ */
  const [state, setState] = useState({
    loading: true,     // true until initial load finishes
    error: "",         // error message if fetch fails
    message: "",       // greeting text from backend
    unreadCount: 0,    // number of unread notifications
    upcoming7: 0,      // number of lessons in next 7 days
  });

  /* ---------------- Load dashboard data -------------------------------- */
  useEffect(() => {
    const controller = new AbortController(); // allows abort if unmounted

    const load = async () => {
      try {
        // 1) Get role-specific greeting/message
        const { data } = await http.get(`/auth/${role}-dashboard`, {
          signal: controller.signal,
        });

        // 2) Load notifications + lessons in parallel
        const [notifsRes, lessonsRes] = await Promise.allSettled([
          listNotifications(),
          getMyLessons(),
        ]);

        // --- Notifications ---
        const notifications = Array.isArray(notifsRes.value)
          ? notifsRes.value
          : [];
        const unreadCount = notifications.filter((n) => !n.isRead).length;

        // --- Lessons (filter to next 7 days) ---
        const now = Date.now();
        const in7 = now + 7 * 24 * 60 * 60 * 1000;
        const lessonsData =
          lessonsRes.status === "fulfilled"
            ? Array.isArray(lessonsRes.value?.data)
              ? lessonsRes.value.data
              : lessonsRes.value?.data?.lessons || []
            : [];
        const upcoming7 = lessonsData.filter((l) => {
          const start = new Date(l.date).getTime();
          return l.status === "scheduled" && start >= now && start <= in7;
        }).length;

        // --- Success: update state ---
        setState({
          loading: false,
          error: "",
          message: data?.message || "Welcome!",
          unreadCount,
          upcoming7,
        });
      } catch (err) {
        // Ignore aborts, otherwise set error state
        if (err.name === "CanceledError" || err.code === "ERR_CANCELED") return;
        setState((s) => ({
          ...s,
          loading: false,
          error: "Access denied or error loading dashboard.",
          message: "",
        }));
      }
    };

    load();
    return () => controller.abort(); // cleanup on unmount
  }, [role]);

  /* ---------------- Quick Actions (role-based) -------------------------- */
  const actions = useMemo(() => {
    // Common shortcuts for all roles
    const common = [
      { to: "/lessons", label: "My Lessons" },
      { to: "/courses", label: "Courses" },
      { to: "/availability", label: "Availability" },
      { to: "/notifications", label: "Notifications" },
      { to: "/profile", label: "Profile" },
    ];
    // Extra links depending on role
    if (role === "admin")
      return [
        { to: "/manage-lessons", label: "Manage Lessons" },
        { to: "/users", label: "Users" },
        ...common,
        { to: "/analytics", label: "Analytics" },
      ];
    if (role === "teacher")
      return [
        { to: "/manage-lessons", label: "Manage Lessons" },
        ...common,
        { to: "/analytics", label: "Analytics" },
      ];
    return common; // student
  }, [role]);

  /* ---------------- Render ---------------------------------------------- */
  return (
    <Box>
      {/* Header with role title + message */}
      <Stack spacing={0.5} sx={{ mb: 2 }}>
        <Typography variant="h5">{roleTitle} Dashboard</Typography>
        <Typography variant="body2" sx={{ opacity: 0.8 }}>
          {state.loading ? "Loading…" : state.message}
        </Typography>
      </Stack>

      {/* Error display */}
      {state.error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          ❌ {state.error}
        </Alert>
      )}

      {/* Main content */}
      {state.loading ? (
        // --- Loading spinner ---
        <Stack direction="row" alignItems="center" spacing={1}>
          <CircularProgress size={20} />
          <Typography variant="body2">Loading…</Typography>
        </Stack>
      ) : (
        <Grid container spacing={2}>
          {/* KPI: Upcoming Lessons */}
          <Grid item xs={12} sm={6} md={4}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="overline">Upcoming Lessons</Typography>
                <Typography variant="h5" sx={{ mt: 0.5 }}>
                  {state.upcoming7}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.7 }}>
                  Next 7 days
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          {/* KPI: Unread Notifications */}
          <Grid item xs={12} sm={6} md={4}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="overline">Unread Notifications</Typography>
                <Typography variant="h5" sx={{ mt: 0.5 }}>
                  {state.unreadCount}
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.7 }}>
                  Since last login
                </Typography>
              </CardContent>
            </Card>
          </Grid>

          {/* Future KPI placeholder (example left in) */}
          {/* <Grid item xs={12} md={4}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="overline">Active Courses</Typography>
                <Typography variant="h5" sx={{ mt: 0.5 }}>
                  —
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.7 }}>
                  (Hook to your courses API)
                </Typography>
              </CardContent>
            </Card>
          </Grid> */}

          {/* Quick Actions */}
          <Grid item xs={12}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="subtitle1" sx={{ mb: 1 }}>
                  Quick Actions
                </Typography>
                <Divider sx={{ mb: 2 }} />
                <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                  {actions.map((a) => (
                    <Button
                      key={a.to}
                      component={RouterLink}
                      to={a.to}
                      variant="outlined"
                      size="small"
                      sx={{ textTransform: "none" }}
                    >
                      {a.label}
                    </Button>
                  ))}
                </Box>
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      )}
    </Box>
  );
}
