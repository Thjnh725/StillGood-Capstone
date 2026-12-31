import assert from "node:assert/strict";
import test from "node:test";
import { apiBase, product, cart, list, publicRequest, request, resolveImageUrl, send, setSession, restoreSession } from "../lib/api.ts";

test("public catalog reads skip credentials without affecting the buyer session", async () => {
  const previousFetch = globalThis.fetch;
  const previousApi = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "http://api.test";
  setSession({ accessToken: "buyer-token", role: "Buyer", fullName: "Buyer", expiresAt: "" });
  let calls = 0;
  try {
    globalThis.fetch = async (_url, options) => {
      calls++;
      assert.equal(options.headers.Authorization, undefined);
      assert.equal(options.headers["Content-Type"], undefined);
      assert.equal(options.credentials, "omit");
      return Response.json({ message: "unavailable" }, { status: 401 });
    };
    await assert.rejects(publicRequest("/api/products/7"));
    assert.equal(calls, 1, "a public error must not trigger session refresh");
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers.Authorization, "Bearer buyer-token");
      assert.equal(options.credentials, "include");
      return Response.json([]);
    };
    await request("/api/addresses");
  } finally {
    setSession(null);
    globalThis.fetch = previousFetch;
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
});

test("API base removes surrounding whitespace and trailing slashes", () => {
  const previousWindow = globalThis.window;
  const previousApi = process.env.NEXT_PUBLIC_API_URL;
  try {
    delete globalThis.window;
    process.env.NEXT_PUBLIC_API_URL = " https://api.example.test \n";
    assert.equal(apiBase(), "https://api.example.test");
    globalThis.window = { __STILLGOOD_API_URL__: " https://api.example.test/// \t" };
    assert.equal(apiBase(), "https://api.example.test");
    window.__STILLGOOD_API_URL__ = "  ";
    assert.equal(apiBase(), "https://api.example.test");
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
});

test("session survives reload, is API-scoped, and clears on logout or expiry", () => {
  const previousWindow = globalThis.window;
  const previousApi = process.env.NEXT_PUBLIC_API_URL;
  const storage = new Map();
  globalThis.window = { sessionStorage: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  } };
  const valid = { accessToken: "session-token", fullName: "Buyer", role: "Buyer", expiresAt: new Date(Date.now() + 60000).toISOString() };
  try {
    process.env.NEXT_PUBLIC_API_URL = "https://first.test";
    setSession(valid);
    assert.deepEqual(restoreSession(), valid);
    process.env.NEXT_PUBLIC_API_URL = "https://second.test";
    assert.equal(restoreSession(), null);
    process.env.NEXT_PUBLIC_API_URL = "https://first.test";
    assert.deepEqual(restoreSession(), valid);
    setSession(null);
    assert.equal(restoreSession(), null);
    setSession({ ...valid, expiresAt: new Date(Date.now() - 1000).toISOString() });
    assert.equal(restoreSession(), null);
    assert.equal(storage.size, 0);
    storage.set("stillgood:session:https://first.test", "broken json");
    assert.equal(restoreSession(), null);
    assert.equal(storage.size, 0);
    window.sessionStorage.getItem = () => { throw new Error("Storage blocked"); };
    assert.equal(restoreSession(), null);
  } finally {
    setSession(null);
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
});

test("seller probe uses scoped credentials without changing buyer requests", async () => {
  const previousFetch = globalThis.fetch;
  process.env.NEXT_PUBLIC_API_URL = "http://api.test";
  setSession({ accessToken: "buyer-token", role: "Buyer", fullName: "Buyer", expiresAt: "" });
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(options.headers.Authorization, url.endsWith("/mine") ? "Bearer seller-token" : "Bearer buyer-token");
      return new Response("[]", { status: 200 });
    };
    await Promise.all([
      request("/api/stores/mine", { headers: { Authorization: "Bearer seller-token" } }),
      request("/api/addresses"),
    ]);
    await request("/api/addresses");
    globalThis.fetch = async () => new Response(null, { status: 403 });
    await assert.rejects(request("/api/addresses"), /đăng nhập lại bằng tài khoản người mua/);
  } finally { globalThis.fetch = previousFetch; setSession(null); }
});

test("V2 product parsing preserves category and does not invent a selling price", () => {
  const p = product(
    {
      maSanPham: 7,
      maCuaHang: 2,
      tenSanPham: "Sữa",
      maDanhMuc: 1,
      giaGoc: 36000,
    },
    [{ maDanhMuc: 1, tenDanhMuc: "Sữa" }],
  );
  assert.equal(p.id, 7);
  assert.equal(p.category, "Sữa");
  assert.equal(p.price, null);
  assert.deepEqual(p.lots, []);
});
test("V2 cart uses lot identity, server price and availability", () => {
  const rows = cart({
    items: [
      {
        maLo: 15,
        tenSanPham: "Sữa",
        soLuong: 2,
        price: { giaBan: 0 },
        available: false,
      },
    ],
  });
  assert.deepEqual(rows[0], {
    lotId: 15,
    productId: 0,
    storeId: 0,
    storeName: "Cửa hàng",
    name: "Sữa",
    image: "",
    quantity: 2,
    price: 0,
    originalPrice: 0,
    discount: 0,
    expiry: undefined,
    available: false,
    pickupDeadline: undefined,
    weightGrams: undefined,
  });
  assert.deepEqual(list(null), []);
  assert.deepEqual(list({ items: [] }), []);
});
test("cart mutation sends V2 payload and JWT without client totals", async () => {
  const previousFetch = globalThis.fetch;
  process.env.NEXT_PUBLIC_API_URL = "http://api.test";
  setSession({
    accessToken: "test-token",
    role: "Buyer",
    fullName: "Buyer",
    expiresAt: "",
  });
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "http://api.test/api/cart/items");
      assert.equal(options.method, "PUT");
      assert.equal(options.headers.Authorization, "Bearer test-token");
      assert.deepEqual(JSON.parse(options.body), { maLo: 15, soLuong: 2 });
      return new Response(null, { status: 204 });
    };
    assert.equal(
      await send("/api/cart/items", "PUT", { maLo: 15, soLuong: 2 }),
      null,
    );
  } finally {
    globalThis.fetch = previousFetch;
    setSession(null);
  }
});
test("API failures remain errors rather than falling back to demo data", async () => {
  const previousFetch = globalThis.fetch;
  process.env.NEXT_PUBLIC_API_URL = "http://api.test";
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ errors: { SoLuong: ["Insufficient stock."] } }),
        { status: 400 },
      );
    await assert.rejects(request("/api/cart"), /Insufficient stock/);
    globalThis.fetch = async () => {
      throw new TypeError("Failed to fetch");
    };
    await assert.rejects(request("/api/products"), /Không kết nối được/);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("resolveImageUrl resolves blob keys, preserves absolute/data URLs, and avoids duplication", () => {
  const previousApi = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "http://localhost:5099";

  try {
    // 1. Products blob key
    assert.equal(
      resolveImageUrl("products/banh-mi-hoa-cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg",
    );

    // 2. Stores / seller avatar blob key
    assert.equal(
      resolveImageUrl("seller/1/10000000000000000000000000000001.jpg"),
      "http://localhost:5099/api/files/images/seller/1/10000000000000000000000000000001.jpg",
    );

    // 3. Leading slashes normalized
    assert.equal(
      resolveImageUrl("/products/banh-mi-hoa-cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg",
    );

    // 4. Preserve valid absolute http/https URLs
    assert.equal(
      resolveImageUrl("https://images.unsplash.com/photo-sample.jpg"),
      "https://images.unsplash.com/photo-sample.jpg",
    );
    assert.equal(
      resolveImageUrl("http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg",
    );

    // 5. Preserve valid data: URIs
    assert.equal(
      resolveImageUrl("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA"),
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA",
    );

    // 6. Avoid duplicate concatenation when already contains /api/files/images/
    assert.equal(
      resolveImageUrl("/api/files/images/products/banh-mi-hoa-cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg",
    );
    assert.equal(
      resolveImageUrl("api/files/images/products/banh-mi-hoa-cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg",
    );

    // 7. Handle empty / whitespace / null / undefined gracefully
    assert.equal(resolveImageUrl(""), "");
    assert.equal(resolveImageUrl("   "), "");
    assert.equal(resolveImageUrl(null), "");
    assert.equal(resolveImageUrl(undefined), "");

    // 8. Safely encode special characters / spaces without double encoding
    assert.equal(
      resolveImageUrl("products/banh mi hoa cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh%20mi%20hoa%20cuc.jpg",
    );
    assert.equal(
      resolveImageUrl("products/banh%20mi%20hoa%20cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh%20mi%20hoa%20cuc.jpg",
    );
  } finally {
    if (previousApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = previousApi;
  }
});

test("Hybrid Image Delivery: resolves public assets directly to CDN while protecting private documents and external URLs", () => {
  const prevApi = process.env.NEXT_PUBLIC_API_URL;
  const prevCdn = process.env.NEXT_PUBLIC_CDN_BASE_URL;
  process.env.NEXT_PUBLIC_API_URL = "http://localhost:5099";
  process.env.NEXT_PUBLIC_CDN_BASE_URL = "https://cdn.stillgood.vn";

  try {
    // 1. Safe public assets route directly to CDN
    assert.equal(
      resolveImageUrl("products/banh-mi-hoa-cuc.jpg"),
      "https://cdn.stillgood.vn/products/banh-mi-hoa-cuc.jpg",
    );
    assert.equal(
      resolveImageUrl("/products/banh-mi-hoa-cuc.jpg"),
      "https://cdn.stillgood.vn/products/banh-mi-hoa-cuc.jpg",
    );
    assert.equal(
      resolveImageUrl("product-images/seller/1/10000000000000000000000000000001.jpg"),
      "https://cdn.stillgood.vn/product-images/seller/1/10000000000000000000000000000001.jpg",
    );
    assert.equal(
      resolveImageUrl("store-images/seller/1/store-banner.jpg"),
      "https://cdn.stillgood.vn/store-images/seller/1/store-banner.jpg",
    );

    // 2. External URLs (Shopee, Lazada, Unsplash, OpenFoodFacts) remain untouched and are NOT mangled
    const shopeeUrl = "https://cf.shopee.vn/file/vn-11134207-7ras8-m83abcdef123456";
    assert.equal(resolveImageUrl(shopeeUrl), shopeeUrl);
    const lazadaUrl = "https://lzd-img-global.slatic.net/g/p/test-product.jpg";
    assert.equal(resolveImageUrl(lazadaUrl), lazadaUrl);
    const unsplashUrl = "https://images.unsplash.com/photo-1509440159596-0249088772ff";
    assert.equal(resolveImageUrl(unsplashUrl), unsplashUrl);

    // 3. Sensitive documents MUST NEVER go to CDN; they must route via API proxy for authorization
    assert.equal(
      resolveImageUrl("private/seller/1/cccd-front.jpg"),
      "http://localhost:5099/api/files/images/private/seller/1/cccd-front.jpg",
    );
    assert.equal(
      resolveImageUrl("seller/1/10000000000000000000000000000002.jpg"), // GPKD
      "http://localhost:5099/api/files/images/seller/1/10000000000000000000000000000002.jpg",
    );
    assert.equal(
      resolveImageUrl("seller/1/10000000000000000000000000000003.jpg"), // CCCD
      "http://localhost:5099/api/files/images/seller/1/10000000000000000000000000000003.jpg",
    );
    assert.equal(
      resolveImageUrl("pod/1/pod-proof.jpg"),
      "http://localhost:5099/api/files/images/pod/1/pod-proof.jpg",
    );

    // 4. Duplicate /api/files/images/ prefix is stripped and routed to CDN for public assets
    assert.equal(
      resolveImageUrl("/api/files/images/products/banh-mi-hoa-cuc.jpg"),
      "https://cdn.stillgood.vn/products/banh-mi-hoa-cuc.jpg",
    );

    // 5. Fallback when CDN is unconfigured or empty: routes safely via API proxy
    delete process.env.NEXT_PUBLIC_CDN_BASE_URL;
    assert.equal(
      resolveImageUrl("products/banh-mi-hoa-cuc.jpg"),
      "http://localhost:5099/api/files/images/products/banh-mi-hoa-cuc.jpg",
    );
  } finally {
    if (prevApi === undefined) delete process.env.NEXT_PUBLIC_API_URL;
    else process.env.NEXT_PUBLIC_API_URL = prevApi;
    if (prevCdn === undefined) delete process.env.NEXT_PUBLIC_CDN_BASE_URL;
    else process.env.NEXT_PUBLIC_CDN_BASE_URL = prevCdn;
  }
});


