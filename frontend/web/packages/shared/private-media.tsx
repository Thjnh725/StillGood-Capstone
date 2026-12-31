"use client";
import { useEffect, useState, type ReactNode } from "react";
import { accessToken, raw, request, str } from "../../lib/api.ts";

// Obtain a short-lived URL only after the API has checked the current user's access.
export function PrivateMedia({ src, alt = "Tài liệu", video = false, children }: {
  src: string; alt?: string; video?: boolean; children?: ReactNode;
}) {
  const token = accessToken();
  const [media, setMedia] = useState({ source: "", token: "", url: "", error: false });
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (!src || !token) return;
      try {
        const response = raw(await request(`/api/files/read-url?key=${encodeURIComponent(src)}`));
        const url = str(response.url);
        if (!url) throw new Error("Missing media URL");
        if (active) {
          setMedia({ source: src, token, url, error: false });
          timer = setTimeout(load, 20 * 60 * 1000);
        }
      } catch { if (active) setMedia({ source: src, token, url: "", error: true }); }
    };
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [src, token]);
  const url = media.source === src && media.token === token ? media.url : "";
  if (!url) return <span>{media.error ? "Không có quyền xem tài liệu." : "Đang tải tài liệu…"}</span>;
  if (video) return <video src={url} controls preload="metadata" />;
  return <a href={url} target="_blank" rel="noreferrer">{children || <img src={url} alt={alt} />}</a>;
}
