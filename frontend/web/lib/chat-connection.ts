import * as signalR from "@microsoft/signalr";
import { accessToken, chatHubUrl, num, parseApiDate, raw, str } from "./api";

export type ChatMessage = {
  maTinNhan: number;
  maCuocTroChuyen: number;
  maCuaHang: number;
  nguoiGuiLoai: string;
  noiDung: string;
  thoiGian: string;
};

export function toChatMessage(v: unknown): ChatMessage {
  const r = raw(v);
  return {
    maTinNhan: num(r.maTinNhan),
    maCuocTroChuyen: num(r.maCuocTroChuyen),
    maCuaHang: num(r.maCuaHang),
    nguoiGuiLoai: str(r.nguoiGuiLoai),
    noiDung: str(r.noiDung),
    thoiGian: str(r.thoiGian),
  };
}

/** API timestamps are UTC without a zone suffix. */
export function chatTime(iso: string) {
  return parseApiDate(iso);
}

export type ChatStatus = "disconnected" | "connecting" | "connected" | "reconnecting";

// One hub connection (/hubs/chat) per signed-in user, shared by the conversation
// list, the open thread and the unread badge.
//   "ReceiveMessage"      -> onChatMessage: messages of conversations this tab joined
//   "ConversationUpdated" -> onChatActivity: any message in the user's conversations
let connection: signalR.HubConnection | null = null;
let connectionToken: string | undefined;
let starting: Promise<signalR.HubConnection> | null = null;
let status: ChatStatus = "disconnected";
let everConnected = false;
const messageListeners = new Set<(m: ChatMessage) => void>();
const activityListeners = new Set<(m: ChatMessage) => void>();
const reconnectListeners = new Set<() => void>();
const statusListeners = new Set<(s: ChatStatus) => void>();

function setStatus(next: ChatStatus) {
  status = next;
  statusListeners.forEach((fn) => fn(next));
}

// Server-side groups are lost with the old connection: after any reconnect the
// views re-join their conversation and fetch what they missed.
function notifyReconnected() {
  reconnectListeners.forEach((fn) => fn());
}

function start(c: signalR.HubConnection) {
  setStatus("connecting");
  const wasConnected = everConnected;
  starting = c
    .start()
    .then(() => {
      everConnected = true;
      setStatus("connected");
      if (wasConnected) notifyReconnected();
      return c;
    })
    .catch((e) => {
      if (connection === c) {
        starting = null;
        setStatus("disconnected");
      }
      throw e;
    });
  return starting;
}

/** Starts (or restarts after the automatic retries gave up) the shared connection. */
export function chatConnection(): Promise<signalR.HubConnection> {
  const token = accessToken();
  if (!token) return Promise.reject(new Error("Vui lòng đăng nhập để trò chuyện."));
  if (connection && connectionToken === token) return starting ?? start(connection);
  stopChatConnection();
  const c = new signalR.HubConnectionBuilder()
    .withUrl(chatHubUrl(), { accessTokenFactory: () => accessToken() || "" })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 20000, 30000])
    .build();
  c.on("ReceiveMessage", (m: unknown) => {
    const message = toChatMessage(m);
    messageListeners.forEach((fn) => fn(message));
  });
  c.on("ConversationUpdated", (m: unknown) => {
    const message = toChatMessage(m);
    activityListeners.forEach((fn) => fn(message));
  });
  c.onreconnecting(() => setStatus("reconnecting"));
  c.onreconnected(() => {
    setStatus("connected");
    notifyReconnected();
  });
  c.onclose(() => {
    if (connection !== c) return;
    starting = null;
    setStatus("disconnected");
  });
  connection = c;
  connectionToken = token;
  everConnected = false;
  return start(c);
}

export function stopChatConnection() {
  const old = connection;
  connection = null;
  starting = null;
  connectionToken = undefined;
  everConnected = false;
  if (old) void old.stop();
  setStatus("disconnected");
}

export function chatStatus() {
  return status;
}

function subscribe<T>(set: Set<T>, fn: T) {
  set.add(fn);
  return () => {
    set.delete(fn);
  };
}
export const onChatMessage = (fn: (m: ChatMessage) => void) => subscribe(messageListeners, fn);
export const onChatActivity = (fn: (m: ChatMessage) => void) => subscribe(activityListeners, fn);
export const onChatReconnected = (fn: () => void) => subscribe(reconnectListeners, fn);
export const onChatStatus = (fn: (s: ChatStatus) => void) => subscribe(statusListeners, fn);

/** Joins the conversation's group (the server checks access); resolves once joined. */
export async function joinConversation(conversationId: number) {
  const c = await chatConnection();
  await c.invoke("JoinConversation", conversationId);
}

export function leaveConversation(conversationId: number) {
  if (connection?.state === signalR.HubConnectionState.Connected)
    connection.invoke("LeaveConversation", conversationId).catch(() => {});
}

export async function sendChatMessage(conversationId: number, content: string) {
  const c = await chatConnection();
  return toChatMessage(await c.invoke("SendMessage", conversationId, content));
}

const READ_EVENT = "stillgood:chat-read";
/** Tells unread badges that a conversation was just read. */
export function notifyChatRead() {
  window.dispatchEvent(new Event(READ_EVENT));
}
export function onChatRead(fn: () => void) {
  window.addEventListener(READ_EVENT, fn);
  return () => window.removeEventListener(READ_EVENT, fn);
}

/** Readable text for a failed hub call (strips SignalR's "...HubException: " prefix). */
export function chatErrorText(e: unknown, fallback: string) {
  return e instanceof Error ? e.message.replace(/^.*HubException: /, "") : fallback;
}
