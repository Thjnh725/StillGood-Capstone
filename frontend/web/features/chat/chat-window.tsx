"use client";
import { ArrowLeft, MessageCircle, Search, Store as StoreIcon, User } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Empty } from "../../components/ui/empty";
import { ListSkeleton } from "../../components/ui/skeleton";
import { list, num, raw, request, send, str } from "../../lib/api";
import { chatTime, notifyChatRead, onChatActivity, onChatReconnected } from "../../lib/chat-connection";
import { useMarketplace } from "../shared/marketplace-provider";
import { ChatAvatar } from "./chat-avatar";
import { ChatPanel } from "./chat-panel";

type Conversation = {
  maCuocTroChuyen: number;
  maCuaHang: number;
  storeName: string;
  storeImage: string;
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
    maCuaHang: num(r.maCuaHang),
    storeName: str(r.storeName),
    storeImage: str(r.storeImage),
    buyerName: str(r.buyerName),
    lastMessage: str(r.lastMessage),
    lastSender: str(r.lastSender),
    lastAt: str(r.lastMessageAt) || str(r.updatedAt),
    unreadCount: num(r.unreadCount),
  };
}

const newestFirst = (a: Conversation, b: Conversation) =>
  (b.lastAt ? chatTime(b.lastAt).getTime() : 0) - (a.lastAt ? chatTime(a.lastAt).getTime() : 0);

const weekdayNames = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Shopee-style: time today, weekday this week, dd/mm otherwise. */
function fmtConvoTime(iso: string) {
  if (!iso) return "";
  const d = chatTime(iso);
  const diffDays = Math.round((startOfDay(new Date()) - startOfDay(d)) / 86_400_000);
  if (diffDays <= 0) return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  if (diffDays < 7) return weekdayNames[d.getDay()];
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" });
}

/** Conversation list + active thread, for buyers (one row per shop) and sellers (one row per customer). Used by /tin-nhan and the floating widget. */
export function ChatWindow() {
  const { session, chatStoreId, setChatStoreId, chatDraft, setChatDraft, setChatOpen } = useMarketplace();
  const isBuyer = session?.role === "Buyer";
  const myType = isBuyer ? "BUYER" : "SELLER";
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [openError, setOpenError] = useState("");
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
    if (id !== null) {
      // Opening the thread marks it read on the server (GET messages).
      setConversations((rows) => rows.map((c) => (c.maCuocTroChuyen === id ? { ...c, unreadCount: 0 } : c)));
    }
  }

  // Conversation list. A conversation opened via "Nhắn tin" but still empty is
  // not returned by the server, so keep it while it is the one on screen.
  useEffect(() => {
    let alive = true;
    request("/api/chat/conversations")
      .then((v) => {
        if (!alive) return;
        const fresh = list(v).map(toConversation);
        setConversations((old) => {
          const kept = old.filter(
            (c) => c.maCuocTroChuyen === selectedRef.current && !fresh.some((f) => f.maCuocTroChuyen === c.maCuocTroChuyen),
          );
          return [...kept, ...fresh].sort(newestFirst);
        });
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

  // "Nhắn tin" on a shop: the server returns the existing conversation for this
  // buyer + shop or creates exactly one (unique constraint), never a duplicate.
  useEffect(() => {
    if (!chatStoreId) return;
    let alive = true;
    const open = isBuyer
      ? send("/api/chat/conversations", "POST", { maCuaHang: chatStoreId }).then(toConversation)
      : Promise.reject(new Error("Chỉ tài khoản người mua mới nhắn tin được cho cửa hàng."));
    open
      .then((row) => {
        if (!alive) return;
        setOpenError("");
        setConversations((old) => {
          const rest = old.filter((c) => c.maCuocTroChuyen !== row.maCuocTroChuyen);
          return [row, ...rest].sort(newestFirst);
        });
        choose(row.maCuocTroChuyen);
      })
      .catch((e) => {
        if (alive) setOpenError(e instanceof Error ? e.message : "Không mở được cuộc trò chuyện.");
      })
      .finally(() => setChatStoreId(null));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatStoreId, isBuyer]);

  // Live updates: refresh the preview, time and unread count, and move the
  // conversation to the top. Unknown conversation (first message from a new
  // customer) -> reload the list.
  useEffect(() => {
    const offMessage = onChatActivity((m) => {
      if (!knownIds.current.has(m.maCuocTroChuyen)) {
        // Not in the list yet (e.g. first message from a new customer): reload it.
        setVersion((n) => n + 1);
        return;
      }
      setConversations((old) => {
        const row = old.find((c) => c.maCuocTroChuyen === m.maCuocTroChuyen);
        if (!row) return old;
        const fromOther = m.nguoiGuiLoai !== myType;
        const updated: Conversation = {
          ...row,
          lastMessage: m.noiDung,
          lastSender: m.nguoiGuiLoai,
          lastAt: m.thoiGian,
          unreadCount: fromOther && selectedRef.current !== row.maCuocTroChuyen ? row.unreadCount + 1 : row.unreadCount,
        };
        return [updated, ...old.filter((c) => c !== row)];
      });
    });
    const offReconnect = onChatReconnected(() => setVersion((n) => n + 1));
    return () => {
      offMessage();
      offReconnect();
    };
  }, [myType]);

  const nameOf = (c: Conversation) =>
    isBuyer ? c.storeName || "Cửa hàng" : c.buyerName || "Khách hàng";
  const current = conversations.find((c) => c.maCuocTroChuyen === selected);
  const needle = query.trim().toLocaleLowerCase("vi");
  const filtered = needle
    ? conversations.filter((c) => nameOf(c).toLocaleLowerCase("vi").includes(needle))
    : conversations;

  if (loading && !conversations.length)
    return <ListSkeleton rows={3} label="Đang tải hội thoại" />;
  if (error && !conversations.length)
    return (
      <Empty title="Không tải được tin nhắn" detail={error}>
        <button className="secondary" onClick={() => setVersion((v) => v + 1)}>
          Thử lại
        </button>
      </Empty>
    );
  if (!conversations.length)
    return (
      <div className="chat-empty-state">
        {openError && (
          <p className="warning" role="alert">
            {openError}
          </p>
        )}
        <Empty
          title="Bạn chưa có cuộc trò chuyện nào"
          detail={
            isBuyer
              ? "Ghé thăm một cửa hàng và bấm “Nhắn tin” để bắt đầu trò chuyện với shop."
              : "Khi khách hàng nhắn tin cho cửa hàng của bạn, hội thoại sẽ hiện ở đây."
          }
        >
          {isBuyer && (
            <Link href="/cua-hang" className="secondary" onClick={() => setChatOpen(false)}>
              <StoreIcon size={16} /> Khám phá cửa hàng
            </Link>
          )}
        </Empty>
      </div>
    );

  return (
    <div className="chat-conversations">
      <div className={`chat-conversation-list${current ? " has-selected" : ""}`}>
        <label className="chat-conversation-search">
          <Search size={15} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isBuyer ? "Tìm theo tên cửa hàng" : "Tìm theo tên khách hàng"}
            aria-label={isBuyer ? "Tìm theo tên cửa hàng" : "Tìm theo tên khách hàng"}
          />
        </label>
        {openError && (
          <p className="warning" role="alert">
            {openError}
          </p>
        )}
        {!filtered.length && (
          <p className="small chat-no-match">
            {isBuyer ? "Không tìm thấy cửa hàng nào." : "Không tìm thấy khách hàng nào."}
          </p>
        )}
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
            {isBuyer ? (
              <ChatAvatar src={c.storeImage} />
            ) : (
              <span className="chat-avatar" aria-hidden="true">
                {nameOf(c).trim().charAt(0).toUpperCase() || <User size={16} />}
              </span>
            )}
            <span className="chat-conversation-text">
              <span className="chat-conversation-row">
                <b>{nameOf(c)}</b>
                <span className="chat-conversation-time">{c.lastMessage ? fmtConvoTime(c.lastAt) : ""}</span>
              </span>
              <span className="chat-conversation-row">
                <span className="chat-conversation-preview">
                  {c.lastMessage
                    ? `${c.lastSender === myType ? "Bạn: " : ""}${c.lastMessage}`
                    : "Chưa có tin nhắn"}
                </span>
                {c.unreadCount > 0 && <span className="chat-conversation-unread">{c.unreadCount}</span>}
              </span>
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
            {isBuyer ? (
              <>
                <ChatAvatar src={current.storeImage} small />
                <Link href={`/cua-hang/${current.maCuaHang}`} onClick={() => setChatOpen(false)}>
                  <b>{nameOf(current)}</b>
                </Link>
              </>
            ) : (
              <>
                <span className="chat-avatar chat-avatar--sm" aria-hidden="true">
                  {nameOf(current).trim().charAt(0).toUpperCase() || <User size={16} />}
                </span>
                <b>{nameOf(current)}</b>
              </>
            )}
          </div>
          <ChatPanel
            key={current.maCuocTroChuyen}
            conversationId={current.maCuocTroChuyen}
            myType={myType}
            initialDraft={chatDraft}
            onDraftApplied={() => setChatDraft("")}
          />
        </div>
      ) : (
        <div className="chat-pick-hint">
          <span className="chat-pick-icon">
            <MessageCircle size={34} aria-hidden="true" />
          </span>
          <h3>Chọn một cuộc trò chuyện</h3>
          <p>Chọn một cửa hàng ở danh sách bên trái để xem tin nhắn và tiếp tục trao đổi.</p>
        </div>
      )}
    </div>
  );
}
