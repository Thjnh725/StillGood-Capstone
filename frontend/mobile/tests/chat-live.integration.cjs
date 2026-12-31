// Explicit opt-in integration runner, NOT included in Jest. No application .env loaded.
// Starts the real backend chat/auth stack against its disposable localhost database.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
const { HubConnectionBuilder, HttpTransportType, LogLevel } = require('@microsoft/signalr');

const dll = process.argv[2];
if (!dll || !path.isAbsolute(dll)) throw new Error('Pass absolute path to the freshly built API test DLL.');
const child = spawn('dotnet', [dll, '--chat-live-fixture'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
let checks = 0;
const hubs = [];
const clients = [];
function loadTypeScript(file, mocks = {}) {
  const compiled = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = new Module(file, module); loaded.filename = file; loaded.paths = module.paths;
  const original = loaded.require.bind(loaded);
  loaded.require = name => Object.hasOwn(mocks, name) ? mocks[name] : original(name);
  loaded._compile(compiled, file); return loaded.exports;
}
const check = (ok, label) => { assert.ok(ok, label); checks++; console.log('PASS', label); };
const lines = createInterface({ input: child.stdout });
// Capture only the readiness JSON; never echo fixture tokens or raw server errors.
const ready = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Local chat fixture did not start in 30s')), 30000);
  lines.on('line', text => { try { const data = JSON.parse(text); if (data.ready) { clearTimeout(timer); resolve(data); } } catch {} });
  child.once('exit', () => { clearTimeout(timer); reject(new Error('Local fixture exited before ready')); });
});
child.stderr.on('data', () => {});
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate) { for (let n = 0; n < 100; n++) { if (predicate()) return; await delay(20); } throw new Error('Expected realtime event not received'); }

(async () => {
  try {
    const f = await ready;
    assert.equal(new URL(f.url).hostname, '127.0.0.1');
    async function api(token, endpoint, method = 'GET', data) {
      return fetch(f.url + '/api/chat/' + endpoint, { method, headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined });
    }
    async function hub(token) {
      const c = new HubConnectionBuilder().withUrl(f.url + '/hubs/chat', { accessTokenFactory: () => token, transport: HttpTransportType.WebSockets }).configureLogging(LogLevel.None).build();
      hubs.push(c); await c.start(); return c;
    }
    check((await api(null, 'conversations')).status === 401, 'anonymous REST rejected');
    check((await api(f.expired, 'conversations')).status === 401, 'expired JWT rejected by actual auth');
    check((await api(f.disabled, 'conversations')).status === 401, 'disabled fixture account rejected');
    check((await api(f.seller, 'conversations', 'POST', { maCuaHang: 9 })).status === 403, 'Seller cannot use Buyer-only start route');
    const started = await api(f.buyer, 'conversations', 'POST', { maCuaHang: 9 }); assert.equal(started.status, 200);
    const conversation = await started.json(); const id = conversation.maCuocTroChuyen;
    check(Number.isInteger(id), 'Buyer starts conversation through real controller');
    check((await api(f.outsider, `conversations/${id}/messages`)).status === 403, 'other Buyer cannot load history');
    check((await api(f.otherSeller, `conversations/${id}/messages`)).status === 403, 'other Seller cannot load history');
    await assert.rejects(() => hub(f.expired)); checks++; console.log('PASS expired JWT hub rejected');
    const buyer = await hub(f.buyer), seller = await hub(f.seller), outsider = await hub(f.outsider);
    const receivedByBuyer = [], receivedBySeller = [], outsiderEvents = [];
    buyer.on('ReceiveMessage', m => receivedByBuyer.push(m)); seller.on('ReceiveMessage', m => receivedBySeller.push(m));
    outsider.on('ReceiveMessage', m => outsiderEvents.push(m)); outsider.on('ConversationUpdated', m => outsiderEvents.push(m));
    await assert.rejects(() => outsider.invoke('JoinConversation', id)); checks++; console.log('PASS outsider cannot join conversation group');
    await assert.rejects(() => outsider.invoke('SendMessage', id, 'forbidden')); checks++; console.log('PASS outsider hub send rejected');
    await buyer.invoke('JoinConversation', id); await seller.invoke('JoinConversation', id);
    await assert.rejects(() => buyer.invoke('SendMessage', id, '  ')); checks++; console.log('PASS empty hub message rejected');
    await assert.rejects(() => buyer.invoke('SendMessage', id, 'x'.repeat(2001))); checks++; console.log('PASS overlong hub message rejected');
    const ack = await buyer.invoke('SendMessage', id, 'Buyer to Seller');
    await until(() => receivedBySeller.length === 1 && receivedByBuyer.length === 1);
    check(ack.maTinNhan === receivedBySeller[0].maTinNhan && ack.nguoiGuiLoai === 'BUYER', 'Buyer message acknowledged and broadcast to Seller');
    const reply = await seller.invoke('SendMessage', id, 'Seller to Buyer');
    await until(() => receivedByBuyer.length === 2);
    check(reply.maTinNhan === receivedByBuyer[1].maTinNhan && reply.nguoiGuiLoai === 'SELLER', 'Seller reply acknowledged and received by Buyer');
    check(outsiderEvents.length === 0, 'unrelated account receives no conversation/user-group events');
    let rows = await (await api(f.seller, 'conversations')).json();
    check(rows[0].unreadCount === 1, 'unread count comes from saved messages');
    check((await api(f.seller, `conversations/${id}/read`, 'POST')).status === 204, 'explicit mark read succeeds');
    rows = await (await api(f.seller, 'conversations')).json(); check(rows[0].unreadCount === 0, 'unread clears after open/read');
    await seller.invoke('LeaveConversation', id); const beforeLeave = receivedBySeller.length;
    await buyer.invoke('SendMessage', id, 'after leave'); await delay(100);
    check(receivedBySeller.length === beforeLeave, 'LeaveConversation stops thread broadcasts');
    await seller.stop();
    for (let i = 0; i < 65; i++) await buyer.invoke('SendMessage', id, 'missed ' + i);
    await seller.start(); await seller.invoke('JoinConversation', id);
    const latest = await (await api(f.seller, `conversations/${id}/messages`)).json();
    const older = await (await api(f.seller, `conversations/${id}/messages?before=${latest.messages[0].maTinNhan}`)).json();
    check(latest.messages.length === 30 && latest.hasMore && older.messages.length === 30, 'reconnected client can catch up with multiple cursor pages');
    check(older.messages.at(-1).maTinNhan < latest.messages[0].maTinNhan, 'real REST cursor has no overlap');
    // Run the actual Mobile Buyer and Seller controller/API/factory source against this host.
    async function mobile(folder, token, role, userId) {
      const root = path.resolve(__dirname, '../../', folder, 'src/features/chat');
      const { ChatClient } = loadTypeScript(path.join(root, 'chatClient.ts'));
      const { createChatConnection } = loadTypeScript(path.join(root, 'connection.ts'), { '@/core/config/env': { env: { apiUrl: f.url } } });
      const { chatApi } = loadTypeScript(path.join(root, 'api/chatApi.ts'), { '@/core/api/httpClient': { apiRequest: async config => {
        const target = new URL(config.url, f.url);
        for (const [key, value] of Object.entries(config.params ?? {})) if (value !== undefined) target.searchParams.set(key, value);
        const response = await fetch(target, { method: config.method ?? 'GET', signal: config.signal, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: config.data ? JSON.stringify(config.data) : undefined });
        if (!response.ok) throw { status: response.status };
        return response.status === 204 ? undefined : response.json();
      } } });
      const client = new ChatClient(chatApi, createChatConnection, () => {}); clients.push(client);
      client.setSession({ accessToken: token, role, userId, expiresAt: new Date(Date.now() + 300000).toISOString() });
      await until(() => client.snapshot().status === 'connected'); client.open(id);
      await until(() => !!client.snapshot().thread.page && !client.snapshot().thread.loading);
      return client;
    }
    const mobileBuyer = await mobile('mobile', f.buyer, 'Buyer', 1);
    const mobileSeller = await mobile('mobile-seller', f.seller, 'Seller', 2);
    check(await mobileBuyer.send('mobile buyer live'), 'actual Mobile Buyer client receives hub ack');
    await until(() => mobileSeller.snapshot().thread.messages.some(m => m.noiDung === 'mobile buyer live'));
    check(true, 'actual Mobile Seller client receives Buyer realtime event');
    check(await mobileSeller.send('mobile seller live'), 'actual Mobile Seller client receives hub ack');
    await until(() => mobileBuyer.snapshot().thread.messages.some(m => m.noiDung === 'mobile seller live'));
    check(true, 'actual Mobile Buyer client receives Seller realtime reply');
    mobileBuyer.setForeground(false);
    let lastMissed;
    for (let i = 0; i < 35; i++) lastMissed = await seller.invoke('SendMessage', id, 'foreground catchup ' + i);
    mobileBuyer.setForeground(true);
    await until(() => mobileBuyer.snapshot().thread.messages.some(m => m.maTinNhan === lastMissed.maTinNhan));
    check(mobileBuyer.snapshot().thread.messages.filter(m => m.noiDung.startsWith('foreground catchup ')).length === 35, 'actual mobile foreground catchup walks more than 30 missed messages');
    const mobileMessages = mobileBuyer.snapshot().thread.messages;
    check(new Set(mobileMessages.map(m => m.maTinNhan)).size === mobileMessages.length, 'actual mobile client deduplicates hub events and history');
    mobileBuyer.setSession(null); mobileSeller.setSession(null);
    check(mobileBuyer.snapshot().thread.messages.length === 0 && mobileSeller.snapshot().conversations.length === 0, 'actual mobile logout clears private chat state');
    console.log(`Chat live integration: ${checks} PASS (loopback + disposable localhost SQL; no device E2E)`);
  } finally {
    clients.forEach(c => c.dispose());
    await Promise.allSettled(hubs.map(c => c.stop()));
    lines.close(); child.stdin.end('\n');
    if (child.exitCode === null) await new Promise(resolve => child.once('exit', resolve));
  }
})().catch(() => { console.error('Chat live integration FAILED; raw errors suppressed to avoid logging fixture tokens.'); process.exitCode = 1; });
