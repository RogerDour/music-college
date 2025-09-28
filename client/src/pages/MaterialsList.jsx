// client/src/pages/MaterialsList.jsx
// -----------------------------------------------------------------------------
// MaterialsList page
// - Displays the list of uploaded course materials for a given course
// - Fetches data from the backend via listMaterials(courseId)
// - Shows filename, type, size, and download/open links
// -----------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { listMaterials } from "../api/materials";

export default function MaterialsList({ courseId }) {
  // -----------------------------
  // State
  // -----------------------------
  const [items, setItems] = useState([]);   // materials array
  const [err, setErr] = useState("");       // error message if fetch fails

  // -----------------------------
  // Fetch materials when courseId changes
  // -----------------------------
  useEffect(() => {
    if (!courseId) return; // no courseId → skip fetch
    listMaterials(courseId)
      .then(setItems)      // update list with API data
      .catch((e) => {
        setErr("Failed to load materials."); // show error if API fails
        console.error(e);
      });
  }, [courseId]);

  // -----------------------------
  // Render
  // -----------------------------
  return (
    <div style={{ maxWidth: 800, margin: "2rem auto" }}>
      <h2>Materials</h2>

      {/* Error message */}
      {err && <p style={{ color: "tomato" }}>{err}</p>}

      {/* List of materials */}
      <ul style={{ display: "grid", gap: 8 }}>
        {items.map((m) => (
          <li
            key={m._id}
            style={{
              border: "1px solid #ddd",
              padding: 12,
              borderRadius: 8,
            }}
          >
            {/* Title */}
            <div>
              <strong>{m.title}</strong>
            </div>

            {/* File metadata */}
            <div>
              Type: {m.mimetype || "—"} | Size:{" "}
              {m.size ? Math.round(m.size / 1024) : 0} KB
            </div>

            {/* Links: Download (if stored locally) / Open (if external URL) */}
            <div style={{ marginTop: 6 }}>
              {m.filename && (
                <a
                  href={`http://localhost:5000/uploads/${m.filename}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Download
                </a>
              )}
              {m.url && (
                <>
                  {" "} |{" "}
                  <a href={m.url} target="_blank" rel="noreferrer">
                    Open
                  </a>
                </>
              )}
            </div>
          </li>
        ))}

        {/* Fallback when no materials exist */}
        {items.length === 0 && <li>No materials yet.</li>}
      </ul>
    </div>
  );
}
