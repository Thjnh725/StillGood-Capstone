"use client";
import { MessageCircle, X } from "lucide-react";
import { useMarketplace } from "../shared/marketplace-provider";
import { ChatWindow } from "./chat-window";
import { useChatUnread } from "./use-chat-unread";

export function ChatWidget() {
  const { session, chatOpen, setChatOpen } = useMarketplace();
  const unread = useChatUnread();
  if (!session || (session.role !== "Buyer" && session.role !== "Seller")) return null;

  return (
    <div className="chat-widget">
      {chatOpen && (
        <div className="chat-widget-panel panel">
          <div className="chat-widget-header">
            <b>
              <MessageCircle size={20} aria-hidden="true" />
              Chat{unread > 0 ? ` (${unread})` : ""}
            </b>
            <button
              type="button"
              className="icon-button"
              aria-label="Đóng"
              onClick={() => setChatOpen(false)}
            >
              <X size={18} />
            </button>
          </div>
          <ChatWindow />
        </div>
      )}
      <button
        type="button"
        className="chat-widget-fab"
        aria-label={chatOpen ? "Đóng Chat" : "Mở Chat"}
        onClick={() => setChatOpen(!chatOpen)}
      >
        {chatOpen ? <X size={22} /> : <MessageCircle size={22} />}
        {!chatOpen && unread > 0 && <span className="chat-widget-badge">{unread}</span>}
      </button>
    </div>
  );
}
