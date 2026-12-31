import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function setup() {
  let state, effect, timer, rows = [], requests = 0;
  const listeners = {};
  const source = fs.readFileSync(new URL("../apps/seller/src/features/chat/use-chat-unread.ts", import.meta.url), "utf8");
  const exports = {};
  const subscribe = name => fn => { listeners[name] = fn; return () => { delete listeners[name]; }; };
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, setTimeout: fn => { timer = fn; return 1; }, clearTimeout: () => { timer = null; },
    require(name) {
      if (name === "react") return { useState: initial => [state ??= initial, value => { state = value; }], useEffect: fn => { effect = fn; } };
      if (name.endsWith("chat-connection")) return { chatConnection: async () => {}, onChatActivity: subscribe("message"), onChatRead: subscribe("read"), onChatReconnected: subscribe("reconnect") };
      return { list: value => value, num: value => Number(value) || 0, request: async () => { requests++; return rows; } };
    },
  });
  const render = (token = "seller-token", role = "Seller") => exports.useChatUnread({ role, accessToken: token });
  return {
    render, start: () => effect(), listeners, setRows: value => { rows = value; }, requests: () => requests,
    async flush() { const next = timer; timer = null; next?.(); await new Promise(resolve => setImmediate(resolve)); },
  };
}

test("seller menu counts unread messages and refreshes on receive, read and reconnect", async () => {
  const state = setup();
  assert.equal(state.render(), 0);
  const cleanup = state.start();
  state.setRows([{ unreadCount: 2 }, { unreadCount: 3 }]);
  await state.flush();
  assert.equal(state.render(), 5);
  for (const event of ["message", "read", "reconnect"]) {
    state.setRows([{ unreadCount: event === "read" ? 0 : 4 }]);
    state.listeners[event]();
    await state.flush();
    assert.equal(state.render(), event === "read" ? 0 : 4);
  }
  assert.equal(state.render("another-seller"), 0);
  cleanup();
  assert.equal(Object.keys(state.listeners).length, 0);
});

test("Buyer sessions do not fetch a seller badge", async () => {
  const state = setup();
  assert.equal(state.render("buyer-token", "Buyer"), 0);
  state.start();
  await state.flush();
  assert.equal(state.requests(), 0);
});
