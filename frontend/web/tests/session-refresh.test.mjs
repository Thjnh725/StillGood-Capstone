import assert from 'node:assert/strict';
import test from 'node:test';
import { request, setSession, restoreSession, restoreSessionAsync } from '../lib/api.ts';

const session = token => ({ accessToken: token, fullName: 'Seller', role: 'Seller', expiresAt: '2099-01-01T00:00:00Z' });
async function fixture(run) {
  const previous = { fetch: globalThis.fetch, window: globalThis.window, api: process.env.NEXT_PUBLIC_API_URL };
  const events = [];
  const storage = new Map();
  process.env.NEXT_PUBLIC_API_URL = 'http://api.test';
  globalThis.window = { sessionStorage: { getItem: k => storage.get(k), setItem: (k,v) => storage.set(k,v), removeItem: k => storage.delete(k) }, dispatchEvent: e => events.push(e.type) };
  try { setSession(session('old')); await run(events); }
  finally {
    setSession(null);
    globalThis.fetch = previous.fetch;
    if (previous.window === undefined) delete globalThis.window; else globalThis.window = previous.window;
    if (previous.api === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = previous.api;
  }
}

test('parallel 401s share one refresh and retry with the new token', () => fixture(async events => {
  let refreshes = 0;
  globalThis.fetch = async (url, options) => {
    if (url.endsWith('/refresh')) {
      refreshes++;
      assert.equal(options.credentials, 'include');
      assert.equal(options.headers['X-StillGood-Client'], 'web');
      await new Promise(resolve => setTimeout(resolve, 10));
      return Response.json(session('new'));
    }
    return options.headers.Authorization === 'Bearer new' ? Response.json({ ok: true }) : Response.json({}, { status: 401 });
  };
  assert.deepEqual(await Promise.all([request('/private/a'), request('/private/b')]), [{ ok: true }, { ok: true }]);
  assert.equal(refreshes, 1);
  assert.equal(restoreSession().accessToken, 'new');
  assert.ok(!events.includes('stillgood:expired'));
}));

test('a delayed 401 cannot expire a newer login', () => fixture(async events => {
  let release;
  globalThis.fetch = async (_url, options) => {
    if (options.headers.Authorization === 'Bearer old') return new Promise(resolve => { release = () => resolve(Response.json({}, { status: 401 })); });
    assert.equal(options.headers.Authorization, 'Bearer new-login');
    return Response.json({ ok: true });
  };
  const pending = request('/private');
  setSession(session('new-login'));
  release();
  assert.deepEqual(await pending, { ok: true });
  assert.equal(restoreSession().accessToken, 'new-login');
  assert.ok(!events.includes('stillgood:expired'));
}));

test('refresh server failure preserves the session for retry', () => fixture(async events => {
  globalThis.fetch = async url => Response.json({}, { status: url.endsWith('/refresh') ? 503 : 401 });
  await assert.rejects(request('/private'), /Chưa thể gia hạn/);
  assert.equal(restoreSession().accessToken, 'old');
  assert.ok(!events.includes('stillgood:expired'));
}));

test('a retry rejected after successful refresh does not loop', () => fixture(async () => {
  let calls = 0;
  globalThis.fetch = async url => { calls++; return url.endsWith('/refresh') ? Response.json(session('new')) : Response.json({}, { status: 401 }); };
  await assert.rejects(request('/private'), { status: 401 });
  assert.equal(calls, 3);
}));

test('remembered cookie restores a session without a stored access token', () => fixture(async () => {
  setSession(null);
  globalThis.fetch = async url => { assert.ok(url.endsWith('/refresh')); return Response.json(session('restored')); };
  assert.equal((await restoreSessionAsync()).accessToken, 'restored');
}));

test('an in-flight refresh cannot overwrite a newer login', () => fixture(async () => {
  let release;
  setSession(null);
  globalThis.fetch = async () => new Promise(resolve => { release = () => resolve(Response.json(session('stale-refresh'))); });
  const pending = restoreSessionAsync();
  setSession(session('new-login'));
  release();
  assert.equal((await pending).accessToken, 'new-login');
  assert.equal(restoreSession().accessToken, 'new-login');
}));
