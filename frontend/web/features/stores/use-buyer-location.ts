"use client";
import { num, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { coordinates } from "./store-discovery";

export function browserLocation() {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Trình duyệt không hỗ trợ lấy vị trí."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      resolve,
      () =>
        reject(
          new Error(
            "Chưa lấy được vị trí. Hãy cho phép truy cập vị trí hoặc chọn địa chỉ đã lưu.",
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  });
}
export function useBuyerLocation() {
  const { addresses, session, locationSource, currentLocation, currentLocationLabel } =
    useMarketplace();
  const buyerAddresses = session?.role === "Buyer" ? addresses : [];
  const address =
    locationSource === "current"
      ? undefined
      : (buyerAddresses.find((a) => String(a.maDiaChi) === locationSource) ??
        buyerAddresses.find((a) => a.macDinh === true) ??
        buyerAddresses[0]);
  return {
    address,
    buyerAddresses,
    source:
      locationSource === "current"
        ? "current"
        : address
          ? String(num(address.maDiaChi))
          : "default",
    origin:
      locationSource === "current"
        ? currentLocation
        : coordinates(address?.viDo, address?.kinhDo),
    originLabel:
      locationSource === "current"
        ? currentLocationLabel || "Đang xác định vị trí…"
        : address
          ? str(address.diaChi)
          : "Chưa chọn địa chỉ",
  };
}
