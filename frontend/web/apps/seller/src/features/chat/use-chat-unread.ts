import { useEffect, useState } from "react";
import { list, num, request, type Session } from "../../lib/api";
import { chatConnection, onChatActivity, onChatRead, onChatReconnected } from "../../lib/chat-connection";

export function useChatUnread(session: Session | null) {
  const token = session?.role === "Seller" ? session.accessToken : "";
  const [count, setCount] = useState({ token: "", unread: 0 });
  useEffect(() => {
    if (!token) return;
    let active = true;
    let generation = 0;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      const current = ++generation;
      clearTimeout(timer);
      timer = setTimeout(() => {
        request("/api/chat/conversations", { headers: { Authorization: `Bearer ${token}` } })
          .then(value => {
            if (active && current === generation)
              setCount({ token, unread: list(value).reduce((sum, row) => sum + Math.max(0, num(row.unreadCount)), 0) });
          })
          .catch(() => {});
      }, 200);
    };
    refresh();
    chatConnection().catch(() => {});
    const unsubscribe = [onChatActivity(refresh), onChatRead(refresh), onChatReconnected(refresh)];
    return () => { active = false; clearTimeout(timer); unsubscribe.forEach(off => off()); };
  }, [token]);
  return token && count.token === token ? count.unread : 0;
}
