// client/src/pages/OAuthLanding.jsx
// -----------------------------------------------------------------------------
// OAuthLanding
// - This page is the redirect target after a successful OAuth login (Google, etc.)
// - The backend redirects here with ?token=<JWT>
// - We store the token, fetch user profile, save details to localStorage, then
//   redirect to the dashboard
// -----------------------------------------------------------------------------

import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";

// Base API URL (fallback: localhost)
const API = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export default function OAuthLanding() {
  // React Router hooks
  const [sp] = useSearchParams();  // read query params (?token=...)
  const navigate = useNavigate();

  useEffect(() => {
    // 1) Grab token from query string
    const token = sp.get("token");
    if (!token) {
      // No token? Redirect back to login with error
      navigate("/login?error=missing_token");
      return;
    }

    // 2) Save token + fetch profile
    (async () => {
      try {
        // Persist token to localStorage
        localStorage.setItem("token", token);

        // Call backend to get the logged-in user's profile
        const me = await axios.get(`${API}/profile`, {
          headers: { Authorization: `Bearer ${token}` },
        });

        // 3) Store user info for later use
        localStorage.setItem("user", JSON.stringify(me.data || {}));
        localStorage.setItem("role", me.data?.role || "");

        // 4) Redirect to dashboard (main app entry point)
        navigate("/dashboard");
      } catch (e) {
        console.error("OAuth landing error:", e);
        // If profile fetch fails, bounce back to login
        navigate("/login?error=profile");
      }
    })();
  }, [sp, navigate]);

  // No UI needed — this page just processes and redirects
  return null;
}
