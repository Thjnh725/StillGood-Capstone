"use client";
import * as signalR from "@microsoft/signalr";
import { useCallback, useEffect, useRef, useState } from "react";
import { accessToken, apiBase, list, num, raw, request, send, str } from "../../lib/api";
import { CATEGORY_LABELS, parseNotification, type AppNotification, type NotificationCategory, type NotificationGroup } from "./notification-utils";
export type { AppNotification } from "./notification-utils";

export function useNotifications({ enabled, sessionKey, onIncoming }: {
  enabled: boolean; sessionKey: string; onIncoming: (item: AppNotification) => void;
}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [groups, setGroups] = useState<NotificationGroup[]>([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [revision, setRevision] = useState(0);
  const sequence = useRef(0);
  const action = useRef(false);
  const incoming = useRef(onIncoming);
  incoming.current = onIncoming;
  const refresh = useCallback(async () => {
    if (!enabled) return;
    const current = ++sequence.current;
    try {
      const body = raw(await request("/api/notifications/overview"));
      if (current !== sequence.current) return;
      setItems(list(body.items).map(parseNotification)); setUnread(num(body.unread));
      setGroups(list(body.groups).filter(g => Object.hasOwn(CATEGORY_LABELS, str(g.category))).map(g => ({
        category: str(g.category) as NotificationCategory, total: num(g.total), unread: num(g.unread), latest: parseNotification(raw(g.latest)),
      })));
      setError(""); setRevision(v => v + 1);
    } catch (e) { if (current === sequence.current) setError(e instanceof Error ? e.message : "Không tải được thông báo."); }
    finally { if (current === sequence.current) setLoading(false); }
  }, [enabled, sessionKey]);

  useEffect(() => {
    setItems([]); setGroups([]); setUnread(0); setError(""); setLoading(enabled);
    if (!enabled) return;
    void refresh();
    const connection = new signalR.HubConnectionBuilder().withUrl(`${apiBase()}/hubs/notifications`, {
      accessTokenFactory: () => accessToken() || "",
    }).withAutomaticReconnect().build();
    connection.on("NhanThongBao", (payload: unknown) => { incoming.current(parseNotification(raw(payload))); void refresh(); });
    connection.onreconnected(() => { void refresh(); });
    connection.start().catch(() => {});
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    // Recover missed pushes even if the initial realtime connection was unavailable.
    const timer = window.setInterval(onFocus, 60000);
    return () => { sequence.current++; window.clearInterval(timer); window.removeEventListener("focus", onFocus); void connection.stop(); };
  }, [enabled, sessionKey, refresh]);

  async function markRead(item: AppNotification) {
    if (item.daDoc) return true;
    if (action.current) return false;
    action.current = true; setPending(true);
    try { await send(`/api/notifications/${item.id}/read`, "PATCH", {}); await refresh(); return true; }
    catch (e) { setError(e instanceof Error ? e.message : "Không đánh dấu đã đọc được. Vui lòng thử lại."); return false; }
    finally { action.current = false; setPending(false); }
  }
  async function markAllRead(category?: NotificationCategory) {
    if (action.current) return;
    action.current = true; setPending(true);
    try { await send(category ? `/api/notifications/categories/${category}/read-all` : "/api/notifications/read-all", "POST", {}); await refresh(); }
    catch (e) { setError(e instanceof Error ? e.message : "Không đánh dấu đã đọc được. Vui lòng thử lại."); }
    finally { action.current = false; setPending(false); }
  }
  return { items, groups, unread, loading, error, pending, revision, refresh, markRead, markAllRead };
}
