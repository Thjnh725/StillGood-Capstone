"use client";
import * as signalR from "@microsoft/signalr";
import { useEffect, useState } from "react";
import {
  accessToken,
  apiBase,
  list,
  num,
  raw,
  request,
  send,
  str,
  type Raw,
} from "../../lib/api";

export type AppNotification = {
  id: number;
  loai: string;
  tieuDe: string;
  noiDung: string;
  duLieu: Raw;
  daDoc: boolean;
  thoiGian: string;
  amThanh: string | null;
};

function fromRest(row: Raw): AppNotification {
  let duLieu: Raw = {};
  try {
    duLieu = raw(JSON.parse(str(row.duLieu) || "{}"));
  } catch {
    duLieu = {};
  }
  return {
    id: num(row.maThongBao),
    loai: str(row.loai),
    tieuDe: str(row.tieuDe),
    noiDung: str(row.noiDung),
    duLieu,
    daDoc: row.daDoc === true,
    thoiGian: str(row.thoiGianTao),
    amThanh: null,
  };
}

function fromPush(row: Raw): AppNotification {
  return {
    id: num(row.maThongBao),
    loai: str(row.loai),
    tieuDe: str(row.tieuDe),
    noiDung: str(row.noiDung),
    duLieu: raw(row.duLieu),
    daDoc: false,
    thoiGian: str(row.thoiGianTao),
    amThanh: row.amThanh ? str(row.amThanh) : null,
  };
}

export function useNotifications({
  enabled,
  sessionKey,
  onIncoming,
}: {
  enabled: boolean;
  sessionKey: string;
  onIncoming: (item: AppNotification) => void;
}) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");

  // Clear stale items when the account changes or the session ends.
  const [wasEnabled, setWasEnabled] = useState(enabled ? sessionKey : "");
  const currentSession = enabled ? sessionKey : "";
  if (wasEnabled !== currentSession) {
    setWasEnabled(currentSession);
    setItems([]);
    setUnread(0);
    setError("");
  }

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let revision = 0;
    const refresh = () => {
      const current = ++revision;
      return request("/api/notifications?limit=30")
      .then((v) => {
        if (!alive || current !== revision) return;
        const body = raw(v);
        setItems(list(body.items).map(fromRest));
        setUnread(num(body.unread));
        setError("");
      })
      .catch(() => {
        if (alive && current === revision) setError("Chưa tải được thông báo. Vui lòng thử lại.");
      });
    };
    void refresh();

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(`${apiBase()}/hubs/notifications`, {
        accessTokenFactory: () => accessToken() || "",
      })
      .withAutomaticReconnect()
      .build();
    connection.on("NhanThongBao", (payload: unknown) => {
      if (!alive) return;
      const item = fromPush(raw(payload));
      onIncoming(item);
      void refresh();
    });
    connection.onreconnected(() => { void refresh(); });
    let retry: ReturnType<typeof setTimeout> | undefined;
    const start = async () => {
      try { await connection.start(); if (alive) await refresh(); }
      catch { if (alive) retry = setTimeout(() => { void start(); }, 5000); }
    };
    void start();
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    window.addEventListener("stillgood:refresh-notifications", onFocus);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") onFocus();
    }, 15000);

    return () => {
      alive = false;
      window.clearInterval(timer);
      if (retry) clearTimeout(retry);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("stillgood:refresh-notifications", onFocus);
      void connection.stop();
    };
    // onIncoming is intentionally read once per session; callers pass stable handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, sessionKey]);

  async function markRead(item: AppNotification) {
    if (item.daDoc) return;
    setItems((old) => old.map((x) => (x.id === item.id ? { ...x, daDoc: true } : x)));
    setUnread((n) => Math.max(0, n - 1));
    await send(`/api/notifications/${item.id}/read`, "PATCH", {}).catch(() => {});
  }

  async function markAllRead() {
    setItems((old) => old.map((x) => ({ ...x, daDoc: true })));
    setUnread(0);
    await send("/api/notifications/read-all", "POST", {}).catch(() => {});
  }

  return { items, unread, error, markRead, markAllRead };
}
