// client/src/pages/ForgotPassword.jsx
// -----------------------------------------------------------------------------
// Forgot Password page
// - Collects the user's email
// - Validates input lightly (required + email format)
// - Calls backend POST /auth/forgot to send reset link
// - Always shows a generic success message (avoid user enumeration attacks)
// - Uses i18n translations if available, with fallback strings
// -----------------------------------------------------------------------------

import { useState } from "react";
import {
  Container,
  Typography,
  TextField,
  Button,
  Stack,
  Alert,
  Paper,
} from "@mui/material";
import { useTranslation } from "react-i18next";   // i18n support
import { useNavigate } from "react-router-dom";   // for redirect to login
import axios from "axios";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function ForgotPassword() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  // ---- Form state -----------------------------------------------------------
  const [email, setEmail] = useState("");   // input field
  const [loading, setLoading] = useState(false); // disable UI during request
  const [err, setErr] = useState("");       // error message
  const [ok, setOk] = useState("");         // success message

  // ---- Handle form submit ---------------------------------------------------
  const handleSubmit = async (e) => {
    e.preventDefault();  // prevent page refresh
    setErr("");
    setOk("");

    const trimmed = email.trim();

    // Validate required field
    if (!trimmed) {
      setErr(t("fillFields") || "Please fill all required fields.");
      return;
    }

    // Very light regex-based email validation
    if (!/^\S+@\S+\.\S+$/.test(trimmed)) {
      setErr(t("invalidEmail") || "Please enter a valid email.");
      return;
    }

    setLoading(true);
    try {
      // Call backend route: POST /auth/forgot
      await axios.post(`${BASE}/auth/forgot`, { email: trimmed });

      // Always show generic success (avoid hinting if email exists)
      setOk(
        t("resetLinkSent") ||
          "If this email exists in our system, a password reset link has been sent.",
      );
      setEmail(""); // clear field
    } catch (e2) {
      // Capture server error or fallback
      console.error("forgot error:", e2?.response || e2);
      const msg =
        e2?.response?.data?.error ||
        t("resetFailed") ||
        "Failed to send reset email. Please try again.";
      setErr(msg);
    } finally {
      setLoading(false);
    }
  };

  // ---- Render ---------------------------------------------------------------
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Stack spacing={2}>
        {/* Page title */}
        <Typography variant="h5" align="center">
          {t("forgotPassword") || "Forgot Password"}
        </Typography>

        {/* Feedback messages */}
        {err && <Alert severity="error">{err}</Alert>}
        {ok && <Alert severity="success">{ok}</Alert>}

        {/* Form container */}
        <Paper variant="outlined" sx={{ p: 2 }}>
          <form onSubmit={handleSubmit}>
            <Stack spacing={2}>
              {/* Email input */}
              <TextField
                fullWidth
                type="email"
                label={t("email") || "Email"}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                autoComplete="email"
              />

              {/* Submit button */}
              <Button
                fullWidth
                variant="contained"
                type="submit"
                disabled={loading}
                sx={{ textTransform: "none" }}
              >
                {loading
                  ? t("loading") || "Loading…"
                  : t("sendResetLink") || "Send Reset Link"}
              </Button>

              {/* Back to login navigation */}
              <Button
                fullWidth
                variant="outlined"
                onClick={() => navigate("/login")}
                disabled={loading}
              >
                {t("backToLogin") || "Back to Login"}
              </Button>
            </Stack>
          </form>
        </Paper>

        {/* Dev hint (useful during local testing without SMTP) */}
        <Typography variant="body2" color="text.secondary" align="center">
          {t("devHint") ||
            "Dev hint: if SMTP is not configured, the reset link is printed in the server console."}
        </Typography>
      </Stack>
    </Container>
  );
}
