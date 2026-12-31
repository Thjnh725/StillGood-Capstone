import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./admin.css";
import "./complaints.css";

// lib/api.ts lives at the repo root, outside this app's own Vite project
// root — Vite's dev-time injection of import.meta.env into that file isn't
// reliable, so read it here (guaranteed reliable inside our own root) and
// hand it off via a global before anything else runs.
(
  window as unknown as { __STILLGOOD_API_URL__?: string }
).__STILLGOOD_API_URL__ = import.meta.env.VITE_API_URL;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
