import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Standalone SPA — deployed to its own subdomain, independent of the buyer
// app's vinext/Cloudflare Worker setup. Talks to the same backend API.
export default defineConfig(({ mode }) => {
  const envDir = path.resolve(__dirname, "../..");
  const env = loadEnv(mode, envDir, "");
  const apiUrl =
    (process.env.NEXT_PUBLIC_API_URL || process.env.VITE_API_URL || env.NEXT_PUBLIC_API_URL || env.VITE_API_URL || "http://localhost:5099").trim();

  return {
    envDir,
    plugins: [react()],
    define: {
      "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(apiUrl),
      "import.meta.env.VITE_API_URL": JSON.stringify(apiUrl),
    },
    resolve: {
      alias: {
        "@stillgood/shared": path.resolve(__dirname, "../../packages/shared"),
        // A couple of copied buyer-app components still reference next/link for
        // an unreachable buyer-only path (see order-feedback.tsx); the app has
        // no router, so this only needs to resolve, not actually navigate.
        "next/link": path.resolve(__dirname, "../../static/next-link.tsx"),
      },
    },
    server: {
      port: 5174,
      host: true,
    },
    build: {
      outDir: "dist",
      emptyOutDir: true,
    },
  };
});
