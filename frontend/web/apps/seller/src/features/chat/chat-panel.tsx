"use client";
// Copy of features/chat/chat-panel.tsx (the seller app is a separate Vite build).
import { ArrowDown, Send } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { list, raw, request, send } from "../../lib/api";
import {
  chatConnection,
  chatErrorText,
  chatStatus,
  chatTime,
  joinConversation,
  leaveConversation,
  notifyChatRead,
  onChatMessage,
  onChatReconnected,
  onChatStatus,
  sendChatMessage,
  toChatMessage,
  type ChatMessage,
  type ChatStatus,
} from "../../lib/chat-connection";

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Divider label above the first message of a new calendar day. */
function dayLabel(iso: string) {
  const d = chatTime(iso);
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000);
  if (diffDays === 0) return "Hôm nay";
  if (diffDays === 1) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** Adds messages by id in time order without duplicates (the sender gets its own message both as the send result and as the broadcast). */
function merge(old: ChatMessage[], incoming: ChatMessage[]) {
  const byId = new Map(old.map((m) => [m.maTinNhan, m]));
  incoming.forEach((m) => byId.set(m.maTinNhan, m));
  return [...byId.values()].sort((a, b) => a.maTinNhan - b.maTinNhan);
}

const NEAR_BOTTOM_PX = 80;

const statusText: Record<ChatStatus, string> = {
  connecting: "Đang kết nối…",
  reconnecting: "Mất kết nối, đang kết nối lại…",
  disconnected: "Không có kết nối tới máy chủ chat.",
  connected: "",
};

/**
 * One conversation thread, updated live over SignalR. Mount it with
 * `key={conversationId}` so switching conversations starts clean and never
 * shows the previous thread.
 */
export function ChatPanel({
  conversationId,
  myType,
  initialDraft,
  onDraftApplied,
}: {
  conversationId: number;
  myType: "BUYER" | "SELLER";
  initialDraft?: string;
  onDraftApplied?: () => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [status, setStatus] = useState<ChatStatus>(chatStatus);
  const [joined, setJoined] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [unseen, setUnseen] = useState(0);
  // A draft carried from where chat was opened (e.g. "Tôi cần hỗ trợ về đơn #67").
  const [text, setText] = useState(() => initialDraft ?? "");
  const [syncKey, setSyncKey] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
  const nearBottom = useRef(true);
  // Where to put the scroll after the next render.
  const scrollMode = useRef<"bottom" | "keep-from-bottom" | "none">("bottom");
  const keepFromBottom = useRef(0);
  const shownIds = useRef(new Set<number>());

  // Latest page of history. Runs again after a reconnect to pick up whatever
  // arrived while offline; merged, so nothing on screen is lost or duplicated.
  useEffect(() => {
    let alive = true;
    request(`/api/chat/conversations/${conversationId}/messages`)
      .then((v) => {
        if (!alive) return;
        const body = raw(v);
        scrollMode.current = syncKey === 0 || nearBottom.current ? "bottom" : "none";
        setMessages((old) => merge(old, list(body.messages).map(toChatMessage)));
        if (syncKey === 0) setHasMore(body.hasMore === true);
        setError("");
        notifyChatRead();
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Không tải được tin nhắn.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [conversationId, syncKey]);

  // Join this conversation's group, re-join after every reconnect (groups
  // belong to the old connection), and leave it when switching away.
  useEffect(() => {
    let alive = true;
    const join = () =>
      joinConversation(conversationId)
        .then(() => {
          if (alive) setJoined(true);
        })
        .catch((e) => {
          if (alive) setError(chatErrorText(e, "Không kết nối được trò chuyện."));
        });
    void join();
    const offStatus = onChatStatus((s) => {
      setStatus(s);
      if (s !== "connected") setJoined(false);
    });
    const offReconnect = onChatReconnected(() => {
      void join();
      setSyncKey((k) => k + 1);
    });
    let readTimer: ReturnType<typeof setTimeout> | undefined;
    const offMessage = onChatMessage((m) => {
      if (m.maCuocTroChuyen !== conversationId) return;
      const mine = m.nguoiGuiLoai === myType;
      // Follow new messages only if the reader is already at the bottom.
      const follow = mine || nearBottom.current;
      scrollMode.current = follow ? "bottom" : "none";
      if (!follow && !shownIds.current.has(m.maTinNhan)) setUnseen((n) => n + 1);
      setMessages((old) => merge(old, [m]));
      if (!mine) {
        // The thread is on screen, so the message counts as read.
        clearTimeout(readTimer);
        readTimer = setTimeout(() => {
          send(`/api/chat/conversations/${conversationId}/read`, "POST", {})
            .then(notifyChatRead)
            .catch(() => {});
        }, 400);
      }
    });
    return () => {
      alive = false;
      clearTimeout(readTimer);
      offStatus();
      offReconnect();
      offMessage();
      leaveConversation(conversationId);
    };
  }, [conversationId, myType]);

  useLayoutEffect(() => {
    shownIds.current = new Set(messages.map((m) => m.maTinNhan));
    const el = listRef.current;
    if (!el) return;
    if (scrollMode.current === "bottom") el.scrollTop = el.scrollHeight;
    else if (scrollMode.current === "keep-from-bottom") el.scrollTop = el.scrollHeight - keepFromBottom.current;
    scrollMode.current = "none";
  }, [messages]);

  // The draft is consumed by this thread only.
  useEffect(() => {
    if (initialDraft) onDraftApplied?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onScroll() {
    const el = listRef.current;
    if (!el) return;
    nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (nearBottom.current && unseen) setUnseen(0);
  }

  function jumpToLatest() {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setUnseen(0);
  }

  async function loadOlder() {
    const first = messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const body = raw(
        await request(`/api/chat/conversations/${conversationId}/messages?before=${first.maTinNhan}`),
      );
      const el = listRef.current;
      keepFromBottom.current = el ? el.scrollHeight - el.scrollTop : 0;
      scrollMode.current = "keep-from-bottom";
      setMessages((old) => merge(old, list(body.messages).map(toChatMessage)));
      setHasMore(body.hasMore === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được tin nhắn cũ.");
    } finally {
      setLoadingOlder(false);
    }
  }

  const canSend = status === "connected" && joined;

  async function sendMessage() {
    const content = text.trim();
    // The ref blocks a second submit before React re-renders the disabled button.
    if (!content || !canSend || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setError("");
    try {
      const saved = await sendChatMessage(conversationId, content);
      scrollMode.current = "bottom";
      setMessages((old) => merge(old, [saved]));
      setText("");
    } catch (e) {
      // Nothing is shown as sent unless the server stored it; keep the text to retry.
      setError(chatErrorText(e, "Không gửi được tin nhắn."));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <div className="chat-panel">
      {status !== "connected" && (
        <div className={`chat-status chat-status--${status}`} role="status">
          <span>{statusText[status]}</span>
          {status === "disconnected" && (
            <button type="button" className="text-button" onClick={() => void chatConnection().catch(() => {})}>
              Thử kết nối lại
            </button>
          )}
        </div>
      )}
      <div className="chat-messages" ref={listRef} onScroll={onScroll}>
        {loading && <p className="small">Đang tải tin nhắn…</p>}
        {!loading && hasMore && (
          <button
            type="button"
            className="text-button chat-load-older"
            onClick={() => void loadOlder()}
            disabled={loadingOlder}
          >
            {loadingOlder ? "Đang tải…" : "Xem tin nhắn cũ hơn"}
          </button>
        )}
        {!loading && !messages.length && !error && (
          <p className="small chat-empty-thread">Chưa có tin nhắn nào. Hãy gửi lời chào để bắt đầu trò chuyện!</p>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const next = messages[i + 1];
          const day = startOfDay(chatTime(m.thoiGian));
          const newDay = !prev || day !== startOfDay(chatTime(prev.thoiGian));
          // Consecutive messages from one sender on one day form a group: tight
          // spacing inside, and the time only under the last bubble.
          const groupStart = newDay || prev.nguoiGuiLoai !== m.nguoiGuiLoai;
          const groupEnd =
            !next || next.nguoiGuiLoai !== m.nguoiGuiLoai || startOfDay(chatTime(next.thoiGian)) !== day;
          const time = chatTime(m.thoiGian);
          return (
            <Fragment key={m.maTinNhan}>
              {newDay && <div className="chat-date-divider">{dayLabel(m.thoiGian)}</div>}
              <div
                className={`chat-bubble${m.nguoiGuiLoai === myType ? " mine" : ""}${groupStart ? " grp-start" : ""}${groupEnd ? " grp-end" : ""}`}
                title={time.toLocaleString("vi-VN")}
              >
                <p>{m.noiDung}</p>
                {groupEnd && (
                  <small>{time.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</small>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>
      {unseen > 0 && (
        <button type="button" className="chat-new-pill" onClick={jumpToLatest}>
          <ArrowDown size={14} /> {unseen} tin nhắn mới
        </button>
      )}
      {error && (
        <p className="warning chat-error" role="alert">
          {error}
        </p>
      )}
      <form
        className="chat-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={canSend ? "Nhập tin nhắn…" : "Đang kết nối…"}
          maxLength={2000}
          disabled={!canSend}
          aria-label="Nội dung tin nhắn"
        />
        <button
          className="icon-button"
          type="submit"
          disabled={!canSend || sending || !text.trim()}
          aria-label={sending ? "Đang gửi" : "Gửi"}
        >
          <Send size={18} />
        </button>
      </form>
    </div>
  );
}
