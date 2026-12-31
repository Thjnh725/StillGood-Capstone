"use client";
import { useState, type FormEvent } from "react";
import { LocateFixed, MapPin, Pencil, Plus } from "lucide-react";
import { num, send, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { browserLocation, useBuyerLocation } from "./use-buyer-location";
import { AddressMapPicker } from "../account/address-map-picker";
import type { Coordinates } from "./store-discovery";

/** Free, keyless reverse geocoding via OSM Nominatim — turns the raw
 * coordinates from the browser's geolocation API into a human-readable
 * address so the user can see exactly where "current location" resolved to. */
async function reverseGeocode(point: Coordinates): Promise<string> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=vi&lat=${point.latitude}&lon=${point.longitude}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Không xác định được địa chỉ.");
  const row = (await response.json()) as { display_name?: string };
  if (!row.display_name) throw new Error("Không xác định được địa chỉ.");
  return row.display_name;
}

export function BuyerLocationPanel() {
  const {
    session,
    setAuth,
    setModal,
    currentLocation,
    setCurrentLocation,
    setLocationSource,
    currentLocationLabel,
    setCurrentLocationLabel,
    refreshPrivate,
  } = useMarketplace();
  const { address, buyerAddresses, source, origin, originLabel } =
    useBuyerLocation();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false);
  const [point, setPoint] = useState<Coordinates | null>(null);
  async function locate() {
    setBusy(true);
    setError("");
    try {
      const { coords } = await browserLocation();
      const here = {
        latitude: coords.latitude,
        longitude: coords.longitude,
      };
      setCurrentLocation(here);
      setLocationSource("current");
      setCurrentLocationLabel("Đang xác định vị trí…");
      reverseGeocode(here)
        .then(setCurrentLocationLabel)
        .catch(() => setCurrentLocationLabel("Vị trí hiện tại"));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lấy được vị trí.");
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!address || !point) return;
    setBusy(true);
    setError("");
    try {
      const addrId = num(address.maDiaChi ?? address.MaDiaChi ?? address.id);
      await send(`/api/addresses/${addrId}`, "PUT", {
        diaChi: str(address.diaChi ?? address.DiaChi),
        tenNguoiNhan: str(address.tenNguoiNhan ?? address.TenNguoiNhan),
        sdt: str(address.sdt ?? address.SDT),
        macDinh:
          address.macDinh === true ||
          address.MacDinh === true ||
          address.MacDinh === 1 ||
          address.MacDinh === "1",
        viDo: point.latitude,
        kinhDo: point.longitude,
      });
      await refreshPrivate();
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa lưu được vị trí.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="buyer-location" aria-label="Vị trí để tìm cửa hàng">
      <div className="bl-head">
        <span className="bl-icon" aria-hidden="true">
          <MapPin size={20} />
        </span>
        <div>
          <h2>Tìm cửa hàng gần bạn</h2>
          <p>
            Chọn địa chỉ để xem khoảng cách và sắp xếp cửa hàng theo độ gần.
          </p>
        </div>
      </div>
      <div className="bl-controls">
        <label className="bl-field">
          Địa chỉ của bạn
          <select
            value={source}
            onChange={(e) => {
              setLocationSource(e.target.value);
              setEditing(false);
              setError("");
            }}
          >
            <option value="default">Chọn vị trí để tính khoảng cách</option>
            {buyerAddresses.map((a) => {
              const id = String(num(a.maDiaChi ?? a.MaDiaChi ?? a.id));
              const text = str(a.diaChi ?? a.DiaChi) || `Địa chỉ #${id}`;
              const isDef =
                a.macDinh === true ||
                a.MacDinh === true ||
                a.MacDinh === 1 ||
                a.MacDinh === "1";
              return (
                <option key={id} value={id}>
                  {text}
                  {isDef ? " (mặc định)" : ""}
                </option>
              );
            })}
            {currentLocation && (
              <option value="current">
                {currentLocationLabel
                  ? `Vị trí hiện tại (${currentLocationLabel})`
                  : "Vị trí hiện tại"}
              </option>
            )}
          </select>
        </label>
        <button
          type="button"
          className="primary bl-btn"
          disabled={busy}
          onClick={() => locate()}
        >
          <LocateFixed size={16} />
          {busy ? "Đang xử lý…" : "Dùng vị trí hiện tại"}
        </button>
        {session?.role === "Buyer" ? (
          <button
            className="secondary bl-btn"
            type="button"
            onClick={() => setModal("address")}
          >
            <Plus size={16} /> Thêm địa chỉ
          </button>
        ) : (
          !session && (
            <button
              className="secondary bl-btn"
              type="button"
              onClick={() => setAuth("login")}
            >
              Đăng nhập để chọn địa chỉ
            </button>
          )
        )}
      </div>

      {address && (
        <button
          className="text-button bl-update"
          type="button"
          onClick={() => {
            setPoint(origin);
            setEditing(!editing);
            setError("");
          }}
        >
          <Pencil size={14} />
          {origin
            ? "Cập nhật vị trí của địa chỉ"
            : "Bổ sung vị trí cho địa chỉ để tính khoảng cách"}
        </button>
      )}
      {editing && address && (
        <form className="location-editor" onSubmit={save}>
          <p>
            Chọn chính xác vị trí của địa chỉ này trên bản đồ. Chỉ dùng vị trí
            hiện tại nếu bạn đang ở địa chỉ này.
          </p>
          <AddressMapPicker
            initial={origin}
            onChange={setPoint}
            addressQuery={str(address.diaChi)}
          />
          <div className="toolbar">
            <button className="primary" disabled={busy || !point}>
              Lưu vị trí địa chỉ
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
    </section>
  );
}
