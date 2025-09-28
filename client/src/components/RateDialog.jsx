import { useState } from "react";
import {
  Dialog, DialogTitle, DialogContent, DialogActions,
  Button, TextField, Rating, Stack
} from "@mui/material";

/** Simple dialog to submit a lesson rating */
export default function RateDialog({ open, onClose, onSubmit, initial = {} }) {
  const [stars, setStars] = useState(initial.rating ?? 4);
  const [comment, setComment] = useState(initial.comment ?? "");

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Rate your lesson</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Rating
            name="lesson-rating"
            value={Number(stars) || 0}
            onChange={(_, v) => setStars(v || 0)}
            precision={0.5}
          />
          <TextField
            label="Optional comment"
            multiline
            minRows={3}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            fullWidth
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={() => onSubmit({ rating: stars, comment: comment.trim() })}>
          Submit
        </Button>
      </DialogActions>
    </Dialog>
  );
}
