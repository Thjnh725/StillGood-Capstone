"use client";
import { Html5Qrcode } from "html5-qrcode";
import { useEffect } from "react";

export function PickupScanner({
  onResult,
  onError,
}: {
  onResult: (text: string) => void;
  onError: (message: string) => void;
}) {
  useEffect(() => {
    const scanner = new Html5Qrcode("pickup-scanner-region");
    let done = false;
    scanner
      .start(
        { facingMode: "environment" },
        { fps: 10, qrbox: 220 },
        (text) => {
          if (done) return;
          done = true;
          onResult(text);
        },
        () => {},
      )
      .catch(() =>
        onError("Không mở được camera. Hãy cấp quyền camera hoặc nhập mã thủ công."),
      );
    return () => {
      done = true;
      scanner
        .stop()
        .catch(() => {})
        .finally(() => scanner.clear());
    };
    // The scanner is mounted once per open; handlers are stable setState wrappers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div id="pickup-scanner-region" className="pickup-scanner" />;
}
