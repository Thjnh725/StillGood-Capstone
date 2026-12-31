"use client";
import { useState } from "react";

export function useChatState() {
  const [chatStoreId, setChatStoreId] = useState<number | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState("");
  return { chatStoreId, setChatStoreId, chatOpen, setChatOpen, chatDraft, setChatDraft };
}
