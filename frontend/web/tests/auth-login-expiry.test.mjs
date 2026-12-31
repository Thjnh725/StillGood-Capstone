import assert from 'node:assert/strict';
import test from 'node:test';
import { request, send, setSession } from '../lib/api.ts';

test('buyer login fallback does not emit a session-expired event before seller login succeeds', async () => {
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const oldApi = process.env.NEXT_PUBLIC_API_URL;
  const expired = [];
  const calls = [];
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  globalThis.window = { sessionStorage: { setItem() {}, removeItem() {} }, dispatchEvent: event => { if (event.type === "stillgood:expired") expired.push(event.type); } };
  try {
    globalThis.fetch = async (url, options) => {
      calls.push(url);
      if (url.endsWith('role=buyer')) return Response.json({ message: 'Invalid credentials' }, { status: 401 });
      if (url.endsWith('role=seller')) return Response.json({ accessToken: 'seller-token', role: 'Seller' });
      assert.equal(options.headers.Authorization, 'Bearer seller-token');
      return Response.json([]);
    };
    await assert.rejects(send('/api/auth/login?role=buyer', 'POST', {}), { status: 401 });
    const result = await send('/api/auth/login?role=seller', 'POST', {});
    setSession({ ...result, fullName: 'Seller', expiresAt: '2099-01-01T00:00:00Z' });
    await request('/api/stores/mine');
    assert.deepEqual(expired, []);
    assert.equal(calls.length, 3);
  } finally {
    setSession(null);
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldApi === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = oldApi;
  }
});

test('a genuinely rejected private session still expires after refresh fails', async () => {
  const oldFetch = globalThis.fetch;
  const oldWindow = globalThis.window;
  const oldApi = process.env.NEXT_PUBLIC_API_URL;
  const expired = [];
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  globalThis.window = { sessionStorage: { setItem() {}, removeItem() {} }, dispatchEvent: event => { if (event.type === "stillgood:expired") expired.push(event.type); } };
  try {
    setSession({ accessToken: 'expired-token', role: 'Seller', fullName: 'Seller', expiresAt: '' });
    globalThis.fetch = async url => Response.json({ message: 'Unauthorized' }, { status: url.endsWith('/refresh') ? 404 : 401 });
    await assert.rejects(request('/api/stores/mine'), { status: 401 });
    assert.deepEqual(expired, ['stillgood:expired']);
  } finally {
    setSession(null);
    globalThis.fetch = oldFetch;
    if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
    if (oldApi === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = oldApi;
  }
});
