// client/src/features/lessons/LessonCard.jsx
// -----------------------------------------------------------------------------
// <LessonCard />
// A presentational card for a single lesson with optional action handlers.
// The card renders different buttons ONLY if the corresponding handler prop
// is provided (so the same component works for Admin/Teacher/Student pages).
//
// New in this version:
//   • "Rate" button support (for students) via onRate prop.
//   • Clear comments + small a11y niceties.
// -----------------------------------------------------------------------------

import {
  Card,
  CardContent,
  CardActions,
  Chip,
  Divider,
  Tooltip,
  Button,
  Typography,
} from "@mui/material";

/**
 * @param {Object}   props
 * @param {Object}   props.lesson          - Lesson document (populated teacherId/studentId allowed)
 * @param {Function} [props.onEdit]        - Called with (lesson) to edit
 * @param {Function} [props.onToggleComplete] - Called with (lesson) to toggle status scheduled/completed
 * @param {Function} [props.onToggleAttended] - Called with (lesson) to toggle attended flag
 * @param {Function} [props.onDelete]      - Called with (lessonId) to delete (admin/teacher)
 * @param {Function} [props.onCancel]      - Called with (lesson) to cancel (student)
 * @param {Function} [props.onRate]        - Called with (lesson) to open rate dialog (student)
 */
export default function LessonCard({
  lesson,
  onEdit,
  onToggleComplete,
  onToggleAttended,
  onDelete,
  onCancel,
  onRate, // ⬅️ NEW: wire "Rate" button if provided
}) {
  // ---- derived times ---------------------------------------------------------
  const start = new Date(lesson.date);
  const dur = Number(lesson.duration || 60);
  const end = new Date(start.getTime() + dur * 60000);
  const isPast = end.getTime() < Date.now();

  // Show Rate button only when:
  //  - this component received an onRate handler (Student page),
  //  - the lesson already ended (isPast),
  //  - and status is "completed" (so students don't rate cancellations/no-shows).
  // If later you add a "ratedByMe" flag from the server, also include: && !lesson.ratedByMe
  const canRate = Boolean(onRate) && isPast && lesson.status === "completed";

  return (
    <Card variant="outlined" sx={{ height: "100%" }}>
      <CardContent>
        {/* Title + time window */}
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          {lesson.title}
        </Typography>
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          {start.toLocaleString()} — {end.toLocaleString()} ({dur}m)
        </Typography>

        <Divider sx={{ my: 1.5 }} />

        {/* Counterpart details – tolerate both populated docs and plain ids */}
        <Typography variant="body2">
          <strong>Teacher:</strong>{" "}
          {lesson.teacherId?.name || lesson.teacherId?.email || "—"}
        </Typography>
        <Typography variant="body2">
          <strong>Student:</strong>{" "}
          {lesson.studentId?.name || lesson.studentId?.email || "—"}
        </Typography>

        {/* Status + markers */}
        <Typography variant="body2" sx={{ mt: 0.5 }}>
          <strong>Status:</strong> {lesson.status}
        </Typography>

        {lesson.attended && (
          <Chip
            label="Attended"
            size="small"
            color="success"
            sx={{ mt: 1 }}
            aria-label="Attended"
          />
        )}
      </CardContent>

      {/* Action row:
          Buttons appear only if their handler props were passed in. */}
      <CardActions sx={{ px: 2, pb: 2, gap: 1, flexWrap: "wrap" }}>
        {/* Edit (admin/teacher on future lessons) */}
        {onEdit && (
          <Tooltip
            title={isPast ? "Past lessons can’t be edited" : ""}
            disableHoverListener={!isPast}
          >
            <span>
              <Button
                size="small"
                variant="outlined"
                onClick={() => onEdit(lesson)}
                disabled={isPast}
              >
                Edit
              </Button>
            </span>
          </Tooltip>
        )}

        {/* Toggle completed/scheduled (admin/teacher on future lessons) */}
        {onToggleComplete && (
          <Tooltip
            title={isPast ? "Past lessons can’t be edited" : ""}
            disableHoverListener={!isPast}
          >
            <span>
              <Button
                size="small"
                onClick={() => onToggleComplete(lesson)}
                disabled={isPast}
              >
                {lesson.status === "completed"
                  ? "Mark Scheduled"
                  : "Mark Completed"}
              </Button>
            </span>
          </Tooltip>
        )}

        {/* Toggle attendance (student self-mark or teacher mark) */}
        {onToggleAttended && (
          <Button
            size="small"
            variant="outlined"
            onClick={() => onToggleAttended(lesson)}
          >
            {lesson.attended ? "Unmark Attended" : "Mark Attended"}
          </Button>
        )}

        {/* NEW: Rate button (student; past + completed only) */}
        {canRate && (
          <Button
            size="small"
            variant="contained"
            onClick={() => onRate(lesson)}
          >
            Rate
          </Button>
        )}

        {/* Hard delete (admin/teacher on future lessons) */}
        {onDelete && (
          <Tooltip
            title={isPast ? "Past lessons can’t be deleted" : ""}
            disableHoverListener={!isPast}
          >
            <span>
              <Button
                size="small"
                color="error"
                onClick={() => onDelete(lesson._id)}
                disabled={isPast}
              >
                Delete
              </Button>
            </span>
          </Tooltip>
        )}

        {/* Student cancel (future lessons) */}
        {onCancel && (
          <Tooltip
            title={isPast ? "Past lessons can’t be cancelled" : ""}
            disableHoverListener={!isPast}
          >
            <span>
              <Button
                size="small"
                color="error"
                onClick={() => onCancel(lesson)}
                disabled={isPast}
              >
                Cancel
              </Button>
            </span>
          </Tooltip>
        )}
      </CardActions>
    </Card>
  );
}
