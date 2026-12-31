"use client";
import { Store as StoreIcon } from "lucide-react";
import { useState } from "react";

/** Round logo of a store, or its initial in a green circle when there is no image (or it fails to load). */
export function ChatAvatar({
  src,
  small,
}: {
  src?: string;
  small?: boolean;
}) {
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const showImage = !!src && brokenSrc !== src;
  return (
    <span className={`chat-avatar${small ? " chat-avatar--sm" : ""}`} aria-hidden="true">
      {showImage ? (
        <img src={src} alt="" onError={() => setBrokenSrc(src ?? null)} />
      ) : (
        <StoreIcon size={small ? 18 : 22} />
      )}
    </span>
  );
}
