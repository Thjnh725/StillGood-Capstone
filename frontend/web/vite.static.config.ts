import { defineConfig, loadEnv } from "vite";
import { aiChatProxy } from "./build/ai-chat-proxy";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig(({ mode }) => ({
  plugins: [react(), aiChatProxy({ ...loadEnv(mode, process.cwd(), ""), ...process.env } as Record<string, string>)],
  define: {
    "process.env.NEXT_PUBLIC_API_URL": JSON.stringify(
      (process.env.NEXT_PUBLIC_API_URL ?? "").trim(),
    ),
    "process.env.NEXT_PUBLIC_SELLER_URL": JSON.stringify(
      process.env.NEXT_PUBLIC_SELLER_URL ?? "",
    ),
  },
  resolve: {
    alias: {
      "next/link": path.resolve(__dirname, "static/next-link.tsx"),
      "next/navigation": path.resolve(__dirname, "static/next-navigation.ts"),
    },
  },
  build: {
    outDir: "dist-static",
    emptyOutDir: true,
  },
}));
