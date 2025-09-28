// client/src/pages/MyCourses.jsx
// -----------------------------------------------------------------------------
// MyCourses
// - Shows the list of courses the current logged-in user is enrolled in
// - Fetches from API: GET /enrollments (via myEnrollments helper)
// - Displays course title, enrollment status, and a link to open materials
// - If still loading → shows spinner
// - If no enrollments → shows placeholder message
// -----------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { myEnrollments } from "../api/enrollments";
import {
  Box,
  Typography,
  Card,
  CardContent,
  Stack,
  CircularProgress,
  Button,
} from "@mui/material";
import { Link as RouterLink } from "react-router-dom";

export default function MyCourses() {
  // null = still loading, [] = no enrollments, [..] = data loaded
  const [items, setItems] = useState(null);

  // Load my enrollments on first render
  useEffect(() => {
    myEnrollments().then(setItems);
  }, []);

  // ------------------------------
  // 1) Loading spinner
  // ------------------------------
  if (!items) {
    return (
      <Stack direction="row" spacing={1} sx={{ p: 2 }}>
        <CircularProgress size={20} />
        <Typography>Loading…</Typography>
      </Stack>
    );
  }

  // ------------------------------
  // 2) Actual content
  // ------------------------------
  return (
    <Box sx={{ maxWidth: 900, mx: "auto", p: 2 }}>
      <Typography variant="h5" sx={{ mb: 2 }}>
        My Courses
      </Typography>

      {/* Case: no enrollments */}
      {items.length === 0 ? (
        <Typography>No enrollments yet.</Typography>
      ) : (
        // Case: show list of enrollments
        <Stack spacing={1.25}>
          {items.map((e) => {
            const c = e.courseId || {};   // course info populated by backend
            const id = c._id || c.id;     // normalize id field
            return (
              <Card key={e._id} variant="outlined">
                <CardContent>
                  {/* Course title */}
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                    {c.title || "(untitled)"}
                  </Typography>

                  {/* Enrollment status */}
                  <Typography variant="body2" sx={{ opacity: 0.8 }}>
                    Status: {e.status}
                  </Typography>

                  {/* Link to materials page for this course */}
                  <Button
                    component={RouterLink}
                    to={`/courses/${id}/materials`}
                    size="small"
                    sx={{ mt: 1, textTransform: "none" }}
                    variant="outlined"
                  >
                    Open materials
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}
    </Box>
  );
}
