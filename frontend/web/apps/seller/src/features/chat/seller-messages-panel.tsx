"use client";
import { ArrowLeft, MessageCircle, Search, Store as StoreIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Empty } from "../../components/ui/empty";
import { list, num, raw, request, str } from "../../lib/api";
import { chatConnection, chatTime, notifyChatRead, onChatActivity, onChatReconnected } from "../../lib/chat-connection";
import { ChatPanel } from "./chat-panel";

type Conversation = {
  maCuocTroChuyen: number;
  storeName: string;
  buyerName: string;
  lastMessage: string;
  lastSender: string;
  lastAt: string;
  unreadCount: number;
};

function toConversation(v: unknown): Conversation {
  const r = raw(v);
  return {
    maCuocTroChuyen: num(r.maCuocTroChuyen),
    storeName: str(r.storeName),
    buyerName: str(r.buyerName),
    lastMessage: str(r.lastMessage),
    lastSender: str(r.lastSender),
    lastAt: str(r.lastMessageAt) || str(r.updatedAt),
    unreadCount: num(r.unreadCount),
  };
}

function fmtTime(iso: string) {
  if (!iso) return "";
  const d = chatTime(iso);
  return new Date().toDateString() === d.toDateString()
    ? d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

/** Seller inbox: one conversation per customer per store, newest first, kept live over the chat hub. */
export function SellerMessagesPanel() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [version, setVersion] = useState(0);
  const selectedRef = useRef<number | null>(null);
  const knownIds = useRef(new Set<number>());
  useEffect(() => {
    knownIds.current = new Set(conversations.map((c) => c.maCuocTroChuyen));
  }, [conversations]);

  function choose(id: number | null) {
    selectedRef.current = id;
    setSelected(id);
    if (id !== null)
      setConversations((rows) => rows.map((c) => (c.maCuocTroChuyen === id ? { ...c, unreadCount: 0 } : c)));
  }

  useEffect(() => {
    let alive = true;
    request("/api/chat/conversations")
      .then((v) => {
        if (!alive) return;
        setConversations(list(v).map(toConversation));
        setError("");
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Không tải được danh sách hội thoại.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [version]);

  useEffect(() => {
    // Connect even with no thread open, so the list updates live.
    chatConnection().catch(() => {});
    const offMessage = onChatActivity((m) => {
      if (!knownIds.current.has(m.maCuocTroChuyen)) {
        // Not in the list yet (e.g. first message from a new customer): reload it.
        setVersion((n) => n + 1);
        return;
      }
      setConversations((old) => {
        const row = old.find((c) => c.maCuocTroChuyen === m.maCuocTroChuyen);
        if (!row) return old;
        const updated: Conversation = {
          ...row,
          lastMessage: m.noiDung,
          lastSender: m.nguoiGuiLoai,
          lastAt: m.thoiGian,
          unreadCount:
            m.nguoiGuiLoai !== "SELLER" && selectedRef.current !== row.maCuocTroChuyen
              ? row.unreadCount + 1
              : row.unreadCount,
        };
        return [updated, ...old.filter((c) => c !== row)];
      });
    });
    const offReconnect = onChatReconnected(() => setVersion((n) => n + 1));
    return () => {
      offMessage();
      offReconnect();
    };
  }, []);

  const current = conversations.find((c) => c.maCuocTroChuyen === selected);
  const needle = query.trim().toLocaleLowerCase("vi");
  const filtered = needle
    ? conversations.filter((c) => (c.buyerName || "Khách hàng").toLocaleLowerCase("vi").includes(needle))
    : conversations;
  const storeCount = new Set(conversations.map((c) => c.storeName)).size;

  if (loading && !conversations.length)
    return <Empty title="Đang tải tin nhắn…" detail="Vui lòng chờ trong giây lát." />;
  if (error && !conversations.length)
    return (
      <Empty title="Không tải được tin nhắn" detail={error}>
        <button className="secondary" onClick={() => setVersion((n) => n + 1)}>
          Thử lại
        </button>
      </Empty>
    );
  if (!conversations.length)
    return (
      <Empty
        title="Chưa có cuộc trò chuyện nào"
        detail="Khi khách hàng nhắn tin cho cửa hàng của bạn, hội thoại sẽ hiện ở đây."
      />
    );

  return (
    <div className="chat-page seller-chat">
      <div className="chat-conversations">
        <div className={`chat-conversation-list${current ? " has-selected" : ""}`}>
          <label className="chat-conversation-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo tên khách hàng"
              aria-label="Tìm theo tên khách hàng"
            />
          </label>
          {!filtered.length && <p className="small chat-no-match">Không tìm thấy khách hàng nào.</p>}
          {filtered.map((c) => (
            <button
              key={c.maCuocTroChuyen}
              type="button"
              className={`chat-conversation-item${selected === c.maCuocTroChuyen ? " selected" : ""}`}
              onClick={() => {
                choose(c.maCuocTroChuyen);
                if (c.unreadCount) notifyChatRead();
              }}
            >
              <span className="chat-avatar" aria-hidden="true">
                {(c.buyerName || "K").trim().charAt(0).toUpperCase()}
              </span>
              <span className="chat-conversation-text">
                <span className="chat-conversation-row">
                  <b>{c.buyerName || "Khách hàng"}</b>
                  <span className="chat-conversation-time">{fmtTime(c.lastAt)}</span>
                </span>
                <span className="chat-conversation-row">
                  <span className="chat-conversation-preview">
                    {c.lastSender === "SELLER" ? "Bạn: " : ""}
                    {c.lastMessage || "Chưa có tin nhắn"}
                  </span>
                  {c.unreadCount > 0 && <span className="chat-conversation-unread">{c.unreadCount}</span>}
                </span>
                {storeCount > 1 && (
                  <span className="chat-conversation-preview">
                    <StoreIcon size={11} /> {c.storeName}
                  </span>
                )}
              </span>
            </button>
          ))}
        </div>
        {current ? (
          <div className="chat-conversation-active">
            <div className="chat-conversation-header">
              <button
                type="button"
                className="icon-button chat-back"
                aria-label="Quay lại danh sách"
                onClick={() => choose(null)}
              >
                <ArrowLeft size={18} />
              </button>
              <span className="chat-avatar chat-avatar--sm" aria-hidden="true">
                {(current.buyerName || "K").trim().charAt(0).toUpperCase()}
              </span>
              <b>{current.buyerName || "Khách hàng"}</b>
              {storeCount > 1 && <span className="small">· {current.storeName}</span>}
            </div>
            <ChatPanel key={current.maCuocTroChuyen} conversationId={current.maCuocTroChuyen} myType="SELLER" />
          </div>
        ) : (
          <div className="chat-pick-hint">
            <span className="chat-pick-icon">
              <MessageCircle size={34} aria-hidden="true" />
            </span>
            <h3>Chọn một cuộc trò chuyện</h3>
            <p>Chọn một khách hàng ở danh sách bên trái để xem và trả lời tin nhắn.</p>
          </div>
        )}
      </div>
    </div>
  );
}
