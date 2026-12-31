"use client";
import { ChatWindow } from "./chat-window";
import { useChatUnread } from "./use-chat-unread";

export function ChatPage() {
  const unread = useChatUnread();
  return (
    <section className="panel chat-page">
      <h2>Tin nhắn{unread > 0 ? ` (${unread})` : ""}</h2>
      <ChatWindow />
    </section>
  );
}
