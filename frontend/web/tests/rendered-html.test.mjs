import assert from "node:assert/strict";
import test from "node:test";
const { default: worker } = await import("../dist/server/index.js");
const env = {
  ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
};
const ctx = { waitUntil() {}, passThroughOnException() {} };
test("production Worker renders the Vietnamese marketplace and direct routes", async () => {
  for (const path of [
    "/",
    "/tim-kiem",
    "/cua-hang",
    "/cua-hang/1",
    "/gio-hang",
    "/don-hang",
    "/ho-tro",
    "/tai-khoan",
    "/san-pham/1",
  ]) {
    const response = await worker.fetch(
      new Request(`http://localhost${path}`, {
        headers: { accept: "text/html" },
      }),
      env,
      ctx,
    );
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.match(html, /<html[^>]*lang="vi"/);
    assert.match(html, /StillGood/);
    assert.equal(
      (html.match(/<header>/g) || []).length,
      1,
      `${path}: shared header`,
    );
    assert.equal(
      (html.match(/<main\b/g) || []).length,
      1,
      `${path}: shared layout`,
    );
    assert.doesNotMatch(
      html,
      /Your site is taking shape|react-loading-skeleton|codex-preview/,
    );
    if (path === "/") {
      assert.match(html, /sg-ai-launcher/);
      assert.match(html, /Trợ lý AI/);
      assert.match(html, /Săn deal cận hạn hot nhất hôm nay/);
      assert.match(html, /Đang tìm những ưu đãi dành cho bạn/);
    }
  }
});

test("unknown routes use the not-found page", async () => {
  const response = await worker.fetch(
    new Request("http://localhost/route-does-not-exist", {
      headers: { accept: "text/html" },
    }),
    env,
    ctx,
  );
  assert.equal(response.status, 404);
  assert.match(await response.text(), /Không tìm thấy trang/);
});
