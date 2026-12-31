import assert from "node:assert/strict";
import test from "node:test";
import { createAiChatHandler } from "../server/ai-chat.ts";
import {
  aiChatEndpoint,
  parseAssistantReply,
  requestAssistant,
} from "../features/assistant/assistant-api.ts";

const post = (body) =>
  new Request("http://localhost/api/ai-chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
const reply = { answer: "Có bánh mì phù hợp.", products: [] };

test("proxy forwards trimmed question and filters with a server-only service key", async () => {
  let sent;
  const handler = createAiChatHandler({
    url: "http://127.0.0.1:8000",
    key: "server-secret",
    fetcher: async (url, options) => {
      sent = { url: String(url), ...options };
      return Response.json(reply);
    },
  });
  const response = await handler(
    post({ question: "  Bánh mì  ", max_price: 30000, admin_key: "ignored" }),
  );
  assert.equal(response.status, 200);
  assert.equal(sent.url, "http://127.0.0.1:8000/api/v1/chat");
  assert.equal(sent.headers["X-AI-Service-Key"], "server-secret");
  assert.equal(sent.redirect, "error");
  assert.deepEqual(JSON.parse(sent.body), {
    question: "Bánh mì",
    max_price: 30000,
  });
  assert.doesNotMatch(await response.text(), /server-secret/);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("invalid questions and filters never call Python", async () => {
  const handler = createAiChatHandler({
    url: "http://127.0.0.1:8000",
    key: "secret",
    fetcher: async () => assert.fail("invalid request reached upstream"),
  });
  for (const body of [
    { question: "   " },
    { question: "x".repeat(1001) },
    { question: "bánh", max_price: -1 },
    { question: "bánh", expires_within_days: 0 },
  ]) {
    assert.equal((await handler(post(body))).status, 422);
  }
});

test("missing credentials returns 503 without a network request", async () => {
  const handler = createAiChatHandler({
    url: "http://127.0.0.1:8000",
    key: "",
    fetcher: async () => assert.fail("unconfigured request reached upstream"),
  });
  assert.equal((await handler(post({ question: "bánh" }))).status, 503);
});

test("server stops reading an oversized streamed body before buffering the whole request", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(5000));
      controller.enqueue(new Uint8Array(5000));
      controller.enqueue(new Uint8Array(5000));
      controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  const handler = createAiChatHandler({
    url: "http://127.0.0.1:8000",
    key: "secret",
    fetcher: async () => assert.fail("oversized request reached upstream"),
  });
  const request = new Request("http://localhost/api/ai-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    duplex: "half",
  });
  assert.equal((await handler(request)).status, 413);
  assert.equal(cancelled, true);
});

test("proxy preserves a bounded quota retry hint and sanitizes other upstream failures", async () => {
  const quota = createAiChatHandler({
    url: "http://127.0.0.1:8000",
    key: "secret",
    fetcher: async () =>
      new Response("private error", {
        status: 429,
        headers: { "Retry-After": "30" },
      }),
  });
  const response = await quota(post({ question: "bánh" }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("Retry-After"), "30");
  assert.doesNotMatch(await response.text(), /private error/);
  const unavailable = createAiChatHandler({
    url: "http://127.0.0.1:8000",
    key: "secret",
    fetcher: async () => {
      throw Error("secret endpoint failure");
    },
  });
  const failed = await unavailable(post({ question: "bánh" }));
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /secret endpoint/);
});

test("product cards derive internal links from verified numeric IDs rather than upstream URLs", () => {
  const result = parseAssistantReply({
    answer: "Bánh",
    products: [
      {
        id: "product-12",
        name: "Bánh mì",
        price: 12000,
        url: "javascript:alert(1)",
        checked_at: "2026-10-26T00:00:00Z",
        lots: [],
      },
    ],
  });
  assert.equal(result.products[0].href, "/san-pham/12");
  assert.throws(() =>
    parseAssistantReply({
      answer: "x",
      products: [{ id: "../bad", price: 1 }],
    }),
  );
});

test("browser client routes to aiChatEndpoint and reports quota cooldown", async () => {
  let target;
  await assert.rejects(
    () =>
      requestAssistant({ question: "bánh" }, undefined, async (url) => {
        target = url;
        return Response.json(
          { message: "Chờ rồi thử lại" },
          { status: 429, headers: { "Retry-After": "20" } },
        );
      }),
    (error) => error.retryAfter === 20 && error.status === 429,
  );
  assert.equal(target, aiChatEndpoint());
});

test("static AI client uses the configured marketplace gateway", () => {
  const previous = process.env.NEXT_PUBLIC_API_URL;
  try {
    process.env.NEXT_PUBLIC_API_URL = "http://localhost:5099";
    assert.equal(aiChatEndpoint(), "http://localhost:5099/api/ai-chat");
    process.env.NEXT_PUBLIC_API_URL = "https://api.example.test/";
    assert.equal(aiChatEndpoint(), "https://api.example.test/api/ai-chat");
    delete process.env.NEXT_PUBLIC_API_URL;
    assert.equal(aiChatEndpoint(), "/api/ai-chat");
  } finally {
    if (previous !== undefined) process.env.NEXT_PUBLIC_API_URL = previous;
    else delete process.env.NEXT_PUBLIC_API_URL;
  }
});
