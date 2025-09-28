// client/src/pages/ResetPassword.jsx

import { useEffect, useState } from "react";
import { useLocation, useParams, useNavigate } from "react-router-dom";
import {
  Container,
  Typography,
  TextField,
  Button,
  Stack,
  Alert,
  Paper,
} from "@mui/material";
import axios from "axios";
import { useTranslation } from "react-i18next";

// Base API URL (comes from .env file or defaults to localhost backend)
const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function ResetPassword() {
  const { t } = useTranslation();
  const { token: tokenFromPath } = useParams(); // token if route = /reset-password/:token
  const location = useLocation(); // to read query string (?token=xyz)
  const navigate = useNavigate();

  // token can come from either path param or query param
  const tokenFromQuery = new URLSearchParams(location.search).get("token");
  const token = tokenFromPath || tokenFromQuery;

  // form states
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);

  // feedback states
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  // if no token found, show error immediately
  useEffect(() => {
    if (!token) {
      setErr(t("missingToken") || "Missing or invalid reset token.");
    }
  }, [token, t]);

  // Submit handler for the reset form
  const submit = async (e) => {
    e.preventDefault();
    setErr("");
    setOk("");

    // client-side validation before hitting API
    if (!token)
      return setErr(t("missingToken") || "Missing or invalid reset token.");
    if (!password || password.length < 6)
      return setErr(
        t("weakPassword") || "Password must be at least 6 characters.",
      );
    if (password !== confirm)
      return setErr(t("passwordsDontMatch") || "Passwords do not match.");

    setLoading(true);
    try {
      // send token + new password to backend
      await axios.post(`${BASE}/auth/reset`, { token, password });

      // success → show message, then redirect to login
      setOk(t("passwordChanged") || "Password changed. Redirecting to login…");
      setTimeout(() => navigate("/login"), 1200);
    } catch (e2) {
      console.error(e2);
      setErr(
        e2?.response?.data?.error || t("resetFailed") || "Reset failed."
      );
    } finally {
      setLoading(false);
    }
  };

  // 🔴 Case: No token at all (invalid link)
  if (!token) {
    return (
      <Container maxWidth="xs" sx={{ py: 4 }}>
        <Alert severity="error">
          {t("missingToken") ||
            "Missing or invalid reset link. Please request a new one."}
        </Alert>
        <Button
          fullWidth
          variant="outlined"
          sx={{ mt: 2 }}
          onClick={() => navigate("/forgot-password")}
        >
          {t("backToForgot") || "Back to Forgot Password"}
        </Button>
      </Container>
    );
  }

  // ✅ Normal case: Valid token → show reset form
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Stack spacing={2}>
        <Typography variant="h5" align="center">
          {t("resetPassword") || "Reset Password"}
        </Typography>

        {/* error/success alerts */}
        {err && <Alert severity="error">{err}</Alert>}
        {ok && <Alert severity="success">{ok}</Alert>}

        {/* reset form */}
        <Paper variant="outlined" sx={{ p: 2 }}>
          <form onSubmit={submit}>
            <Stack spacing={2}>
              <TextField
                type="password"
                label={t("newPassword") || "New password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                fullWidth
              />
              <TextField
                type="password"
                label={t("confirmPassword") || "Confirm password"}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                fullWidth
              />
              <Button
                type="submit"
                variant="contained"
                fullWidth
                disabled={loading || !token}
              >
                {loading
                  ? t("loading") || "Loading…"
                  : t("setNewPassword") || "Set new password"}
              </Button>
              <Button
                variant="outlined"
                fullWidth
                onClick={() => navigate("/login")}
              >
                {t("backToLogin") || "Back to Login"}
              </Button>
            </Stack>
          </form>
        </Paper>
      </Stack>
    </Container>
  );
}
