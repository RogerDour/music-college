// client/src/pages/Login.jsx
// -----------------------------------------------------------------------------
// Login Page
// - Lets user log in with email + password
// - Supports "remember me" (persists email in localStorage)
// - Supports Google OAuth (redirect to server /auth/google)
// - Switch between languages (English / Hebrew)
// - On success → saves token, role, userId, user object in localStorage
// -----------------------------------------------------------------------------

import { useState } from "react";
import {
  Container,
  Typography,
  TextField,
  Button,
  Stack,
  Alert,
  IconButton,
  InputAdornment,
  Checkbox,
  FormControlLabel,
  Paper,
  Link,
} from "@mui/material";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { useTranslation } from "react-i18next";
import { login } from "../api/auth"; // API helper for login
import { Link as RouterLink, useNavigate } from "react-router-dom";

export default function Login() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  // ---- Form state -----------------------------------------------------------
  const [form, setForm] = useState({
    email: localStorage.getItem("rememberEmail") || "", // prefill if remembered
    password: "",
    remember: !!localStorage.getItem("rememberEmail"),  // check if remembered
  });
  const [showPw, setShowPw] = useState(false); // toggle visibility of password
  const [loading, setLoading] = useState(false); // disable button during login
  const [err, setErr] = useState(""); // error message
  const [ok, setOk] = useState("");   // success message

  // Server base (used for OAuth redirect)
  const SERVER_ORIGIN =
    import.meta.env.VITE_SERVER_ORIGIN || "http://localhost:5000";

  // Generic form change handler (for email/password fields)
  const onChange = (e) =>
    setForm((s) => ({ ...s, [e.target.name]: e.target.value }));

  // ---- Submit login ---------------------------------------------------------
  const onSubmit = async (e) => {
    e.preventDefault();
    setErr("");
    setOk("");

    // Validate input
    if (!form.email || !form.password) {
      setErr(t("fillFields"));
      return;
    }

    setLoading(true);
    try {
      // Call API → login
      const res = await login(form.email, form.password);

      // Persist authentication info
      localStorage.setItem("token", res.data.token);
      localStorage.setItem("role", res.data.user.role);
      localStorage.setItem(
        "userId",
        res.data.user.id || res.data.user._id || "",
      );
      localStorage.setItem("user", JSON.stringify(res.data.user || {}));

      // Handle "remember me" email storage
      if (form.remember) localStorage.setItem("rememberEmail", form.email);
      else localStorage.removeItem("rememberEmail");

      // Show greeting message
      setOk(`${t("welcome")}, ${res.data.user.name || ""}`);
      setForm((s) => ({ ...s, password: "" })); // clear password field

      // Redirect to dashboard
      navigate("/dashboard");
    } catch (e2) {
      console.error("Login failed", e2);
      setErr(t("loginFailed"));
    } finally {
      setLoading(false);
    }
  };

  // ---- Render ---------------------------------------------------------------
  return (
    <Container maxWidth="xs" sx={{ py: 4 }}>
      <Stack spacing={2}>
        {/* Language Switch (manual toggle for i18n) */}
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button
            size="small"
            variant="outlined"
            onClick={() => i18n.changeLanguage("en")}
          >
            English
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => i18n.changeLanguage("he")}
          >
            עברית
          </Button>
        </Stack>

        {/* Page title */}
        <Typography variant="h5" align="center">
          {t("login")}
        </Typography>

        {/* Feedback messages */}
        {err && <Alert severity="error">{err}</Alert>}
        {ok && <Alert severity="success">{ok}</Alert>}

        <Paper variant="outlined" sx={{ p: 2 }}>
          <form onSubmit={onSubmit}>
            <Stack spacing={2}>
              {/* Email input */}
              <TextField
                label={t("email")}
                name="email"
                value={form.email}
                onChange={onChange}
                fullWidth
                autoComplete="email"
              />

              {/* Password input with show/hide toggle */}
              <TextField
                label={t("password")}
                name="password"
                type={showPw ? "text" : "password"}
                value={form.password}
                onChange={onChange}
                fullWidth
                autoComplete="current-password"
                InputProps={{
                  endAdornment: (
                    <InputAdornment position="end">
                      <IconButton
                        onClick={() => setShowPw((s) => !s)}
                        edge="end"
                        aria-label="toggle password"
                      >
                        {showPw ? <VisibilityOff /> : <Visibility />}
                      </IconButton>
                    </InputAdornment>
                  ),
                }}
              />

              {/* Remember me checkbox */}
              <FormControlLabel
                control={
                  <Checkbox
                    checked={form.remember}
                    onChange={(e) =>
                      setForm((s) => ({ ...s, remember: e.target.checked }))
                    }
                  />
                }
                label={t("rememberMe") || "Remember me"}
              />

              {/* Login button */}
              <Button
                type="submit"
                variant="contained"
                disabled={loading}
                sx={{ textTransform: "none" }}
              >
                {loading ? t("loading") || "Loading…" : t("login")}
              </Button>

              {/* Google OAuth login */}
              <Button
                variant="outlined"
                fullWidth
                sx={{ mt: 1 }}
                onClick={() =>
                  (window.location.href = `${SERVER_ORIGIN}/auth/google`)
                }
              >
                {t("googleContinue")}
              </Button>

              {/* Links: Forgot password & Signup */}
              <Stack direction="row" justifyContent="space-between">
                <Link component={RouterLink} to="/forgot-password" variant="body2">
                  {t("forgotPassword")}
                </Link>
                <Link component={RouterLink} to="/signup" variant="body2">
                  {t("noAccount")}
                </Link>
              </Stack>
            </Stack>
          </form>
        </Paper>
      </Stack>
    </Container>
  );
}
