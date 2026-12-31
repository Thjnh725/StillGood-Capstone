import assert from "node:assert/strict";
import test from "node:test";
import { uploadImage, setSession } from "../lib/api.ts";

const name = `seller/1/${"a".repeat(32)}.png`;
const image = () => new File(["image-bytes"], "photo.png", { type: "image/png" });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
async function setup(run) {
  const oldFetch = globalThis.fetch, oldApi = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "https://api.test";
  setSession({ accessToken: "api-token", role: "Seller", fullName: "Seller", expiresAt: "" });
  try { await run(); } finally {
    globalThis.fetch = oldFetch; setSession(null);
    if (oldApi === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = oldApi;
  }
}
for (const container of ["product-images", "store-images", "variant-images", "review-images", "buyer-images"]) {
  test(`${container}: owner name -> single-blob SAS -> PUT -> verified API URL`, () => setup(async () => {
    let count = 0;
    globalThis.fetch = async (url, options) => {
      count++;
      if (count !== 3) assert.equal(options.headers.Authorization, "Bearer api-token");
      if (count === 1) {
        assert.equal(url, "https://api.test/api/FileUpload/generate-blob-name?fileExtension=.png");
        return json({ blobName: name });
      }
      if (count === 2) {
        const u = new URL(url);
        assert.equal(u.pathname, `/api/FileUpload/sas-token/${container}`);
        assert.equal(u.searchParams.get("blobName"), name);
        return json({ containerUri: `https://storage.blob.core.windows.net/${container}`, sasToken: "sp=c&sr=b&sig=secret", maxFileSize: 10485760, allowedMimeTypes: ["image/png"] });
      }
      if (count === 3) {
        assert.equal(url, `https://storage.blob.core.windows.net/${container}/${name}?sp=c&sr=b&sig=secret`);
        assert.equal(options.method, "PUT");
        assert.equal(options.headers.Authorization, undefined);
        assert.equal(options.headers["x-ms-blob-type"], "BlockBlob");
        assert.equal(options.credentials, "omit");
        assert.equal(await options.body.text(), "image-bytes");
        return new Response(null, { status: 201 });
      }
      assert.equal(url, "https://api.test/api/FileUpload/verify-upload");
      assert.deepEqual(JSON.parse(options.body), { containerName: container, blobName: name });
      return json({ blobUrl: `https://api.test/api/files/images/${container}/${name}` });
    };
    assert.equal(await uploadImage(image(), container), `https://api.test/api/files/images/${container}/${name}`);
    assert.equal(count, 4);
  }));
}
for (const container of ["private-documents", "complaint-images"]) {
  test(`${container}: authenticated multipart keeps documents private`, () => setup(async () => {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://api.test/api/files/images?isPrivate=true");
      assert.equal(options.headers.Authorization, "Bearer api-token");
      assert.ok(options.body instanceof FormData);
      return json({ url: `https://api.test/api/files/images/private/${name}` });
    };
    assert.equal(await uploadImage(image(), container), `https://api.test/api/files/images/private/${name}`);
  }));
}
test("invalid images fail before API requests", () => setup(async () => {
  globalThis.fetch = async () => assert.fail("unexpected API request");
  await assert.rejects(uploadImage(new File([], "empty.png", { type: "image/png" })), /10 MB/);
  await assert.rejects(uploadImage(new File(["text"], "file.html", { type: "text/html" })), /JPEG/);
  await assert.rejects(uploadImage(new File([new Uint8Array(10485761)], "large.png", { type: "image/png" })), /10 MB/);
}));
test("failed Azure PUT does not verify or return a URL", () => setup(async () => {
  let count = 0;
  globalThis.fetch = async () => {
    count++;
    if (count === 1) return json({ blobName: name });
    if (count === 2) return json({ containerUri: "https://storage.blob.core.windows.net/product-images", sasToken: "sp=c&sig=secret" });
    if (count === 3) return new Response(null, { status: 403 });
    assert.fail("must not verify rejected upload");
  };
  await assert.rejects(uploadImage(image()), /Azure.*403/);
  assert.equal(count, 3);
}));
test("malformed SAS and cross-owner names are rejected", () => setup(async () => {
  let count = 0;
  globalThis.fetch = async () => ++count === 1 ? json({ blobName: name }) : json({ containerUri: "https://unexpected.test/product-images", sasToken: "sig=secret" });
  await assert.rejects(uploadImage(image()), /địa chỉ Azure/);
  globalThis.fetch = async () => json({ blobName: "../other-file.png" });
  await assert.rejects(uploadImage(image()), /tên ảnh/);
}));
test("video evidence stays private", () => setup(async () => {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://api.test/api/files/images?isPrivate=true");
    assert.equal(options.body.get("file").type, "video/mp4");
    return json({ url: "https://api.test/api/files/images/private/buyer/1/proof.mp4" });
  };
  assert.match(await uploadImage(new File(["video"], "proof.mp4", { type: "video/mp4" }), "complaint-images"), /\/private\//);
}));
