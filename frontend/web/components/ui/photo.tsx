"use client";
import { Package } from "lucide-react";
import { useState } from "react";
import { resolveImageUrl, apiBase, cdnBase } from "../../lib/api";

export function Photo({
  src,
  alt,
  className = "",
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [prevSrc, setPrevSrc] = useState(src);
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const [fallbackSrc, setFallbackSrc] = useState<string | null>(null);

  if (prevSrc !== src) {
    setPrevSrc(src);
    setBrokenSrc(null);
    setFallbackSrc(null);
  }

  const resolved = fallbackSrc || resolveImageUrl(src);
  const cdn = cdnBase();
  const base = apiBase();

  const handleError = () => {
    // Nếu ảnh tải từ CDN thất bại, tự động fallback an toàn về API proxy
    if (cdn && resolved.startsWith(cdn) && base) {
      const cleanKey = resolved.slice(cdn.length).replace(/^\/+/, "");
      const proxyUrl = `${base}/api/files/images/${cleanKey}`;
      if (proxyUrl !== resolved) {
        setFallbackSrc(proxyUrl);
        return;
      }
    }
    setBrokenSrc(resolved);
  };

  return resolved && brokenSrc !== resolved ? (
    <img
      src={resolved}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={handleError}
    />
  ) : (
    <div className={`photo-placeholder ${className}`}>
      <Package size={38} />
      <span>{alt}</span>
    </div>
  );
}
