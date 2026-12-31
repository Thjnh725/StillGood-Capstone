"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import { coordinates, type Coordinates } from "./store-discovery";
import {
  reverseGeocode,
  normalizeAddressComponents,
  type NormalizedAddress,
  type Province,
} from "@stillgood/shared/address-geocoding";

type SearchResult = { label: string; point: Coordinates };

/** Free, keyless geocoding via OSM Nominatim — no Google Maps billing account
 * needed. Usage policy allows light client-side use (~1 request/second); the
 * search button here is manual (no live-as-you-type) to stay well under that. */
async function geocode(query: string): Promise<SearchResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error("Không tìm được địa điểm.");
  const rows = (await response.json()) as {
    display_name: string;
    lat: string;
    lon: string;
  }[];
  return rows
    .map((row) => ({
      label: row.display_name,
      point: coordinates(row.lat, row.lon),
    }))
    .filter((row): row is SearchResult => row.point !== null);
}

type Props = {
  /** Pre-fills the marker/view when editing a store that already has coordinates. */
  initial?: Coordinates | null;
  /** Controlled coordinates from parent form */
  activePoint?: Coordinates | null;
  /** The address already typed elsewhere in the form (detail + ward/tỉnh).
   * Keeps the search box synced to it and re-searches (debounced) on every
   * change, so the seller never has to retype an address they already
   * entered. Stops once a point is picked — editing the box by hand after
   * that is a one-off override, not meant to be overwritten again. */
  addressQuery?: string;
  /** Callback fired when reverse geocoding completes from GPS or map click */
  onAddressResolved?: (resolved: NormalizedAddress, coords: Coordinates) => void;
  /** Callback when coordinates change */
  onChange?: (point: Coordinates | null) => void;
  /** Callback when locating status changes */
  onLocatingChange?: (locating: boolean) => void;
};

/** Seller-app counterpart of the buyer app's AddressMapPicker — picks the
 * store's exact pickup point so buyers get a real distance instead of
 * "Chưa xác định khoảng cách". Leaflet is loaded only after mounting. */
export function StoreMapPicker({
  initial,
  activePoint,
  addressQuery,
  onAddressResolved,
  onChange,
  onLocatingChange,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const selectPoint = useRef<
    ((point: Coordinates | null, doReverse?: boolean, source?: string) => void) | null
  >(null);
  const geocodingRequestId = useRef(0);
  const abortController = useRef<AbortController | null>(null);

  const isPointControlled = activePoint !== undefined;
  const [internalPoint, setInternalPoint] = useState<Coordinates | null>(
    initial ?? null,
  );
  const point = isPointControlled ? (activePoint ?? null) : internalPoint;

  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState<{
    type: "info" | "warning" | "success" | "error";
    message: string;
  } | null>(null);
  const [query, setQuery] = useState(addressQuery?.trim() ?? "");
  const [syncedAddressQuery, setSyncedAddressQuery] = useState(addressQuery);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  // Keeps the search box mirroring the address typed elsewhere in the form
  if (addressQuery !== syncedAddressQuery) {
    setSyncedAddressQuery(addressQuery);
    if (!point) setQuery(addressQuery?.trim() ?? "");
  }

  async function resolvePointAddress(coords: Coordinates, source: string) {
    const currentReq = ++geocodingRequestId.current;
    if (abortController.current) {
      abortController.current.abort();
    }
    const controller = new AbortController();
    abortController.current = controller;

    try {
      const reverseResult = await reverseGeocode(coords, controller.signal);
      if (currentReq !== geocodingRequestId.current) return;

      const catalog =
        ((await import("../../data/vietnam-provinces.json")).default as Province[]);
      const normalized = normalizeAddressComponents(reverseResult, catalog);

      if (currentReq !== geocodingRequestId.current) return;
      onAddressResolved?.(normalized, coords);

      if (source === "gps") {
        if (normalized.matchConfidence === "full") {
          setStatusMessage({
            type: "success",
            message: "Đã tự động điền địa chỉ cửa hàng từ vị trí GPS.",
          });
        } else if (normalized.matchConfidence === "province_ward") {
          setStatusMessage({
            type: "info",
            message:
              "Đã xác định Tỉnh/Thành phố và Phường/Xã từ GPS. Vui lòng kiểm tra lại số nhà, tên đường.",
          });
        } else if (normalized.matchConfidence === "province_only") {
          setStatusMessage({
            type: "info",
            message:
              "Đã xác định Tỉnh/Thành phố từ GPS. Vui lòng chọn Phường/Xã.",
          });
        } else {
          setStatusMessage({
            type: "warning",
            message:
              "Đã ghim vị trí cửa hàng trên bản đồ. Vui lòng chọn địa chỉ hành chính.",
          });
        }
      } else if (
        source === "map_click" ||
        source === "marker_drag" ||
        source === "search_pick" ||
        source === "center_pick"
      ) {
        if (normalized.matchConfidence === "full") {
          setStatusMessage({
            type: "success",
            message: "Đã cập nhật vị trí và tự động điền địa chỉ cửa hàng.",
          });
        } else {
          setStatusMessage({
            type: "info",
            message: "Đã cập nhật tọa độ vị trí cửa hàng trên bản đồ.",
          });
        }
      }
    } catch (e: unknown) {
      if (currentReq !== geocodingRequestId.current) return;
      if (e instanceof Error && e.name === "AbortError") return;
      setStatusMessage({
        type: "warning",
        message:
          "Đã ghim vị trí trên bản đồ. Bạn có thể kiểm tra hoặc nhập địa chỉ chi tiết.",
      });
    } finally {
      if (currentReq === geocodingRequestId.current) {
        setLocating(false);
        onLocatingChange?.(false);
      }
    }
  }

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    let marker: Marker | undefined;
    void import("leaflet")
      .then((L) => {
        if (disposed || !container.current) return;
        const start = point ??
          initial ?? { latitude: 10.7769, longitude: 106.7009 };
        const instance = L.map(container.current, {
          scrollWheelZoom: false,
        }).setView([start.latitude, start.longitude], initial || point ? 16 : 12);
        map.current = instance;
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
        })
          .on("tileerror", () => {
            if (!disposed)
              setError("Không tải được bản đồ. Hãy kiểm tra kết nối mạng.");
          })
          .addTo(instance);

        const choose = (
          next: Coordinates | null,
          doReverse = false,
          source = "manual",
        ) => {
          setLocating(false);
          if (!isPointControlled) setInternalPoint(next);
          onChange?.(next);
          setError("");

          if (!next) {
            if (marker) {
              marker.remove();
              marker = undefined;
            }
            return;
          }

          const latlng: [number, number] = [next.latitude, next.longitude];
          if (marker) marker.setLatLng(latlng);
          else {
            marker = L.marker(latlng, {
              draggable: true,
              title: "Điểm nhận hàng — kéo để điều chỉnh",
              icon: L.divIcon({
                className: "address-map-pin",
                html: '<span aria-hidden="true"></span>',
                iconSize: [28, 28],
                iconAnchor: [14, 14],
              }),
            }).addTo(instance);
            marker.on("dragend", () => {
              const position = marker!.getLatLng().wrap();
              const valid = coordinates(position.lat, position.lng);
              if (valid) choose(valid, true, "marker_drag");
            });
          }

          if (doReverse) {
            void resolvePointAddress(next, source);
          }
        };

        selectPoint.current = choose;
        if (point || initial) choose(point ?? initial ?? null, false);

        instance.on("click", (event) => {
          const position = event.latlng.wrap();
          const valid = coordinates(position.lat, position.lng);
          if (valid) choose(valid, true, "map_click");
        });

        observer = new ResizeObserver(() => instance.invalidateSize());
        observer.observe(container.current);
        setReady(true);
      })
      .catch(() => {
        if (!disposed)
          setError("Không tải được bản đồ. Vui lòng đóng và mở lại.");
      });
    return () => {
      disposed = true;
      geocodingRequestId.current += 1;
      if (abortController.current) abortController.current.abort();
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
      selectPoint.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- map is created once; `initial` only seeds the first render.
  }, []);

  function locate() {
    if (!navigator.geolocation) {
      setError("Trình duyệt không hỗ trợ định vị. Hãy chọn điểm trên bản đồ.");
      return;
    }
    setLocating(true);
    onLocatingChange?.(true);
    setError("");
    setStatusMessage({
      type: "info",
      message: "Đang xác định vị trí và giải mã địa chỉ...",
    });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next = coordinates(
          position.coords.latitude,
          position.coords.longitude,
        );
        if (!next) {
          setLocating(false);
          onLocatingChange?.(false);
          setError("Không xác định được vị trí hợp lệ.");
          return;
        }
        map.current?.setView([next.latitude, next.longitude], 17);
        selectPoint.current?.(next, true, "gps");
      },
      (failure) => {
        setLocating(false);
        onLocatingChange?.(false);
        setError(
          failure.code === 1
            ? "Bạn chưa cho phép định vị. Hãy cấp quyền hoặc chọn điểm trên bản đồ."
            : "Không lấy được vị trí hiện tại. Hãy thử lại hoặc chọn trên bản đồ.",
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  async function search(q: string) {
    if (!q.trim()) return;
    setSearching(true);
    setError("");
    setResults([]);
    try {
      const found = await geocode(q.trim());
      if (!found.length) setError("Không tìm thấy địa điểm phù hợp.");
      setResults(found);
    } catch {
      setError(
        "Không tìm được địa điểm. Hãy thử lại hoặc chọn trực tiếp trên bản đồ.",
      );
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    if (point || !addressQuery?.trim()) return;
    const timer = setTimeout(() => void search(addressQuery.trim()), 900);
    return () => clearTimeout(timer);
  }, [addressQuery, point]);

  function pickResult(result: SearchResult) {
    selectPoint.current?.(result.point, true, "search_pick");
    map.current?.setView([result.point.latitude, result.point.longitude], 17);
    setResults([]);
    setQuery(result.label);
  }

  return (
    <section className="address-map-picker" aria-label="Chọn điểm nhận hàng">
      <div className="address-map-search" role="search">
        <label className="field">
          Tìm địa điểm trên bản đồ
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void search(query);
              }
            }}
            placeholder="Ví dụ: 123 Lê Lợi, Phường Bến Nghé…"
          />
        </label>
        <button
          type="button"
          className="secondary"
          disabled={searching || !query.trim()}
          onClick={() => void search(query)}
        >
          {searching ? "Đang tìm…" : "Tìm kiếm"}
        </button>
      </div>
      {!point && addressQuery?.trim() && (
        <p className="small">
          Đang tự động tìm theo địa chỉ bạn đã nhập ở trên…
        </p>
      )}
      {!!results.length && (
        <ul className="address-map-results">
          {results.map((result, i) => (
            <li key={i}>
              <button type="button" onClick={() => pickResult(result)}>
                {result.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="text-button"
        disabled={!ready || locating}
        onClick={locate}
      >
        {locating ? "Đang xác định vị trí…" : "Dùng vị trí hiện tại"}
      </button>
      <div
        ref={container}
        className="address-map"
        aria-label="Bản đồ chọn điểm nhận hàng"
      />
      <button
        type="button"
        className="text-button"
        disabled={!ready}
        onClick={() => {
          const center = map.current?.getCenter().wrap();
          if (center) {
            const next = coordinates(center.lat, center.lng);
            if (next) selectPoint.current?.(next, true, "center_pick");
          }
        }}
      >
        Chọn điểm giữa bản đồ
      </button>
      <p className="small" role="status">
        {point
          ? `Đã chọn: ${point.latitude.toFixed(6)}, ${point.longitude.toFixed(6)}. Hãy kiểm tra ghim trước khi lưu.`
          : "Chưa chọn điểm nhận hàng. Bản đồ ban đầu hiển thị TP. Hồ Chí Minh."}
      </p>
      {statusMessage && (
        <p className={`small map-status-${statusMessage.type}`} role="status">
          {statusMessage.message}
        </p>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      <input type="hidden" name="viDo" value={point?.latitude ?? ""} />
      <input type="hidden" name="kinhDo" value={point?.longitude ?? ""} />
    </section>
  );
}
