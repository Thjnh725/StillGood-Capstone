"use client";
import { useEffect, useState } from "react";
import { list, num, raw, request } from "../../lib/api";
import {
  chatConnection,
  onChatActivity,
  onChatRead,
  onChatReconnected,
  stopChatConnection,
} from "../../lib/chat-connection";
import { useMarketplace } from "../shared/marketplace-provider";

/** Total unread messages across all conversations, for the header badge and page heading; kept live over the chat hub. */
export function useChatUnread() {
  const { session } = useMarketplace();
  const [unread, setUnread] = useState(0);
  const role = session?.role;
  const token = session?.accessToken;
  const active = !!token && (role === "Buyer" || role === "Seller");
  useEffect(() => {
    if (!active) {
      stopChatConnection();
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const myType = role === "Buyer" ? "BUYER" : "SELLER";
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        request("/api/chat/conversations")
          .then((v) => {
            if (alive) setUnread(list(v).reduce((n, c) => n + num(raw(c).unreadCount), 0));
          })
          .catch(() => {});
      }, 300);
    };
    refresh();
    chatConnection().catch(() => {});
    const offs = [
      onChatActivity((m) => {
        if (m.nguoiGuiLoai !== myType) refresh();
      }),
      onChatRead(refresh),
      onChatReconnected(refresh),
    ];
    return () => {
      alive = false;
      clearTimeout(timer);
      offs.forEach((off) => off());
    };
  }, [active, role, token]);
  return active ? unread : 0;
}
