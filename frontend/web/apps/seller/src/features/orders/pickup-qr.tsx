"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

export function PickupQr({ value }: { value: string }) {
  const [dataUrl, setDataUrl] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value, { width: 160, margin: 1 })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [value]);
  return dataUrl ? (
    <img
      className="pickup-qr"
      src={dataUrl}
      width={160}
      height={160}
      alt="Mã QR nhận hàng tại cửa hàng"
    />
  ) : null;
}
