import {
  normalizeAssistantInput,
  parseAssistantReply,
} from "../features/assistant/assistant-api.ts";

type ProxyConfig = { url?: string; key?: string; fetcher?: typeof fetch };

function json(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });
}

async function readBody(request: Request): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 8192) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

export function createAiChatHandler(config: ProxyConfig) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "POST")
      return json({ message: "Method not allowed" }, 405, { Allow: "POST" });
    const origin = request.headers.get("origin");
    if (origin && origin !== new URL(request.url).origin)
      return json({ message: "Origin not allowed" }, 403);
    let target: URL;
    try {
      const base = new URL(config.url || "http://127.0.0.1:8000");
      if (
        !config.key?.trim() ||
        base.username ||
        base.password ||
        base.search ||
        base.hash ||
        !(
          base.protocol === "https:" ||
          (base.protocol === "http:" &&
            ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname))
        )
      )
        throw Error("Invalid proxy config");
      target = new URL("/api/v1/chat", base);
    } catch {
      return json({ message: "Assistant is not configured" }, 503);
    }
    if (!request.headers.get("content-type")?.includes("application/json")) {
      return json({ message: "JSON required" }, 415);
    }
    let input;
    try {
      const text = await readBody(request);
      if (text === null) return json({ message: "Request too large" }, 413);
      input = normalizeAssistantInput(JSON.parse(text));
    } catch {
      return json({ message: "Invalid question or filters" }, 422);
    }
    try {
      const response = await (config.fetcher || fetch)(target.toString(), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-AI-Service-Key": config.key!,
        },
        body: JSON.stringify(input),
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]),
      });
      if (response.status === 429) {
        const value = Number(response.headers.get("Retry-After") || 60);
        const seconds = Number.isFinite(value)
          ? Math.min(300, Math.max(1, Math.ceil(value)))
          : 60;
        return json({ message: "Assistant is busy" }, 429, {
          "Retry-After": String(seconds),
        });
      }
      if (!response.ok)
        return json(
          { message: "Assistant request failed" },
          response.status === 422 ? 422 : response.status === 503 ? 503 : 502,
        );
      return json(parseAssistantReply(await response.json()));
    } catch {
      return json({ message: "Assistant is temporarily unavailable" }, 502);
    }
  };
}

export async function POST(request: Request): Promise<Response> {
  return createAiChatHandler({
    url: process.env.AI_SERVICE_URL,
    key: process.env.AI_SERVICE_API_KEY,
  })(request);
}
