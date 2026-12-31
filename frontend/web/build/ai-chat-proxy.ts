import type { Plugin } from "vite";
import { createAiChatHandler } from "../server/ai-chat";

/** Local-only server middleware: these values never enter Vite's client define. */
export function aiChatProxy(env: Record<string, string>): Plugin {
  const handler = createAiChatHandler({
    url: env.AI_SERVICE_URL,
    key: env.AI_SERVICE_API_KEY,
  });
  return {
    name: "stillgood-local-ai-chat",
    enforce: "pre",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = req.url?.split("?")[0];
        if (pathname !== "/api/ai-chat" && pathname !== "/api/ai/chat") return next();
        const controller = new AbortController();
        res.on("close", () => {
          if (!res.writableEnded) controller.abort();
        });
        try {
          const chunks: Buffer[] = [];
          let length = 0;
          for await (const chunk of req) {
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            length += buffer.length;
            if (length > 8192) {
              res.writeHead(413, {
                "Content-Type": "application/json",
                "Cache-Control": "no-store",
              });
              res.end(JSON.stringify({ message: "Request too large" }));
              return;
            }
            chunks.push(buffer);
          }
          const headers = new Headers();
          for (const [key, value] of Object.entries(req.headers)) {
            if (value !== undefined)
              headers.set(key, Array.isArray(value) ? value.join(", ") : value);
          }
          const method = req.method || "GET";
          const request = new Request(
            `http://${req.headers.host || "localhost:3000"}${req.url}`,
            {
              method,
              headers,
              signal: controller.signal,
              ...(method !== "GET" && method !== "HEAD"
                ? { body: Buffer.concat(chunks) }
                : {}),
            },
          );
          const response = await handler(request);
          if (!res.destroyed) {
            res.writeHead(
              response.status,
              Object.fromEntries(response.headers),
            );
            res.end(await response.text());
          }
        } catch {
          if (!res.destroyed) {
            res.writeHead(502, {
              "Content-Type": "application/json",
              "Cache-Control": "no-store",
            });
            res.end(
              JSON.stringify({
                message: "Assistant is temporarily unavailable",
              }),
            );
          }
        }
      });
    },
  };
}
