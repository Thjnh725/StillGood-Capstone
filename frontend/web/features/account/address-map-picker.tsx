"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, Marker } from "leaflet";
import { coordinates, type Coordinates } from "../stores/store-discovery";
import {
  normalizeAddressComponents,
  reverseGeocode,
  type NormalizedAddress,
  type Province,
} from "../../lib/address-geocoding";

type SearchResult = { label: string; point: Coordinates };

export type StatusBanner = {
  type: "info" | "success" | "warning" | "error";
  message: string;
};

/** Free, keyless geocoding via OSM Nominatim */
async function geocode(
  query: string,
  signal?: AbortSignal,
): Promise<SearchResult[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(query)}`;
  const response = await fetch(url, { signal });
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
  /** Pre-fills the marker/view when editing a location that already has coordinates. */
  initial?: Coordinates | null;
  /** Controlled coordinates from parent form */
  point?: Coordinates | null;
  /** Optional hook for callers that manage the point outside a plain <form> submit. */
  onChange?: (point: Coordinates | null) => void;
  /** The address query typed elsewhere in the form for forward geocoding sync. */
  addressQuery?: string;
  /** Fires when reverse geocoding resolves coordinates to structured address components. */
  onAddressResolved?: (resolved: NormalizedAddress, coords: Coordinates) => void;
  /** Fires when GPS or geocoding locating state changes */
  onLocatingChange?: (locating: boolean) => void;
  /** Optional external status banner from parent */
  statusBanner?: StatusBanner | null;
  /** Fires when status changes */
  onStatusChange?: (status: StatusBanner | null) => void;
};

/** Leaflet is loaded only after mounting: it requires the browser DOM. */
export function AddressMapPicker({
  initial,
  point: controlledPoint,
  onChange,
  addressQuery,
  onAddressResolved,
  onLocatingChange,
  statusBanner: externalStatusBanner,
  onStatusChange,
}: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const lastReportedPoint = useRef<Coordinates | null>(null);
  const selectPoint = useRef<
    ((point: Coordinates | null, resolveAddress?: boolean, source?: string) => void) | null
  >(null);
  const geocodingRequestId = useRef(0);
  const abortController = useRef<AbortController | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isPointControlled = controlledPoint !== undefined;
  const [internalPoint, setInternalPoint] = useState<Coordinates | null>(
    initial ?? null,
  );
  const activePoint = isPointControlled ? controlledPoint : internalPoint;

  const [provincesCatalog, setProvincesCatalog] = useState<Province[] | null>(null);
  const [ready, setReady] = useState(false);
  const [locating, setLocating] = useState(false);
  const [localStatus, setLocalStatus] = useState<StatusBanner | null>(null);
  const [query, setQuery] = useState(addressQuery?.trim() ?? "");
  const [syncedAddressQuery, setSyncedAddressQuery] = useState(addressQuery);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);

  const activeStatus = externalStatusBanner !== undefined
    ? externalStatusBanner
    : localStatus;

  function updateStatus(status: StatusBanner | null) {
    setLocalStatus(status);
    onStatusChange?.(status);
  }

  // Load provinces catalog for reverse geocoding normalization
  useEffect(() => {
    let alive = true;
    import("../../data/vietnam-provinces.json")
      .then((mod) => {
        if (alive) setProvincesCatalog(mod.default as Province[]);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Sync search box with address typed elsewhere in the form
  if (addressQuery !== syncedAddressQuery) {
    setSyncedAddressQuery(addressQuery);
    if (!activePoint) setQuery(addressQuery?.trim() ?? "");
  }

  // Perform reverse geocoding on a coordinate with race condition prevention
  async function resolvePointAddress(
    coords: Coordinates,
    source: string,
  ) {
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
        provincesCatalog ??
        ((await import("../../data/vietnam-provinces.json")).default as Province[]);
      const normalized = normalizeAddressComponents(reverseResult, catalog);

      if (currentReq !== geocodingRequestId.current) return;
      onAddressResolved?.(normalized, coords);

      if (source === "gps") {
        if (normalized.matchConfidence === "full") {
          updateStatus({
            type: "success",
            message:
              "Đã tự động điền địa chỉ từ vị trí GPS. Vui lòng kiểm tra lại trước khi lưu.",
          });
        } else if (normalized.matchConfidence === "province_ward") {
          updateStatus({
            type: "info",
            message:
              "Đã xác định Tỉnh/Thành phố và Phường/Xã từ GPS. Vui lòng bổ sung số nhà, tên đường.",
          });
        } else if (normalized.matchConfidence === "province_only") {
          updateStatus({
            type: "info",
            message:
              "Đã xác định Tỉnh/Thành phố từ GPS. Vui lòng chọn Phường/Xã và nhập số nhà.",
          });
        } else {
          updateStatus({
            type: "warning",
            message:
              "Đã ghim vị trí trên bản đồ. Vui lòng chọn địa chỉ hành chính thủ công.",
          });
        }
      } else if (source === "marker_drag" || source === "map_click") {
        if (normalized.matchConfidence === "full") {
          updateStatus({
            type: "success",
            message: "Đã cập nhật vị trí mới và tự động điền địa chỉ.",
          });
        } else if (normalized.matchConfidence === "province_ward") {
          updateStatus({
            type: "info",
            message:
              "Vị trí mới: Đã cập nhật Tỉnh/Thành phố và Phường/Xã. Vui lòng bổ sung số nhà nếu cần.",
          });
        } else if (normalized.matchConfidence === "province_only") {
          updateStatus({
            type: "info",
            message:
              "Vị trí mới: Đã cập nhật Tỉnh/Thành phố. Vui lòng chọn Phường/Xã.",
          });
        } else {
          updateStatus({
            type: "info",
            message: "Đã cập nhật tọa độ trên bản đồ.",
          });
        }
      }
    } catch (e: unknown) {
      if (currentReq !== geocodingRequestId.current) return;
      if (e instanceof Error && e.name === "AbortError") return;
      updateStatus({
        type: "warning",
        message:
          "Không thể xác định tên địa chỉ từ tọa độ lúc này. Tọa độ đã được ghim, bạn có thể điền địa chỉ thủ công.",
      });
    } finally {
      if (currentReq === geocodingRequestId.current) {
        setLocating(false);
        onLocatingChange?.(false);
      }
    }
  }

  // Initialize Leaflet Map
  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    void import("leaflet")
      .then((L) => {
        if (disposed || !container.current) return;
        const start = activePoint ??
          initial ?? { latitude: 10.7769, longitude: 106.7009 };
        const instance = L.map(container.current, {
          scrollWheelZoom: false,
        }).setView([start.latitude, start.longitude], initial || activePoint ? 16 : 12);
        map.current = instance;

        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution:
            '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
        })
          .on("tileerror", () => {
            if (!disposed)
              updateStatus({
                type: "error",
                message: "Không tải được bản đồ. Hãy kiểm tra kết nối mạng.",
              });
          })
          .addTo(instance);

        const applyMarker = (latlng: [number, number]) => {
          if (markerRef.current) {
            markerRef.current.setLatLng(latlng);
          } else {
            const m = L.marker(latlng, {
              draggable: true,
              title: "Điểm giao hàng — kéo để điều chỉnh",
              icon: L.divIcon({
                className: "address-map-pin",
                html: '<span aria-hidden="true"></span>',
                iconSize: [28, 28],
                iconAnchor: [14, 14],
              }),
            }).addTo(instance);

            m.on("dragend", () => {
              const position = m.getLatLng().wrap();
              const valid = coordinates(position.lat, position.lng);
              if (valid) {
                if (debounceTimer.current) clearTimeout(debounceTimer.current);
                debounceTimer.current = setTimeout(() => {
                  choose(valid, true, "marker_drag");
                }, 350);
              }
            });

            markerRef.current = m;
          }
        };

        const choose = (
          next: Coordinates | null,
          doReverse = false,
          source = "manual",
        ) => {
          lastReportedPoint.current = next;
          if (!isPointControlled) setInternalPoint(next);
          onChange?.(next);

          if (!next) {
            if (markerRef.current) {
              markerRef.current.remove();
              markerRef.current = null;
            }
            return;
          }

          const latlng: [number, number] = [next.latitude, next.longitude];
          applyMarker(latlng);

          if (doReverse) {
            void resolvePointAddress(next, source);
          }
        };

        selectPoint.current = choose;

        if (initial || activePoint) {
          choose(activePoint ?? initial ?? null, false);
        }

        instance.on("click", (event) => {
          const position = event.latlng.wrap();
          const valid = coordinates(position.lat, position.lng);
          if (valid) {
            if (debounceTimer.current) clearTimeout(debounceTimer.current);
            debounceTimer.current = setTimeout(() => {
              choose(valid, true, "map_click");
            }, 300);
          }
        });

        observer = new ResizeObserver(() => instance.invalidateSize());
        observer.observe(container.current);
        setReady(true);
      })
      .catch(() => {
        if (!disposed)
          updateStatus({
            type: "error",
            message: "Không tải được bản đồ. Vui lòng đóng và mở lại.",
          });
      });

    return () => {
      disposed = true;
      geocodingRequestId.current += 1;
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
      if (abortController.current) abortController.current.abort();
      observer?.disconnect();
      map.current?.remove();
      map.current = null;
      markerRef.current = null;
      selectPoint.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external coordinates changes (e.g. parent cleared point or searched new ward)
  useEffect(() => {
    if (!ready || !selectPoint.current) return;
    // Do not re-apply if activePoint matches what this picker just reported
    const isSamePoint =
      (activePoint === null && lastReportedPoint.current === null) ||
      (activePoint &&
        lastReportedPoint.current &&
        activePoint.latitude === lastReportedPoint.current.latitude &&
        activePoint.longitude === lastReportedPoint.current.longitude);

    if (isSamePoint) return;

    lastReportedPoint.current = activePoint;
    if (activePoint) {
      selectPoint.current(activePoint, false);
      map.current?.setView([activePoint.latitude, activePoint.longitude], 16);
    } else {
      selectPoint.current(null, false);
    }
  }, [activePoint, ready]);

  // Handle GPS location click
  function locate() {
    if (!navigator.geolocation) {
      updateStatus({
        type: "error",
        message: "Trình duyệt không hỗ trợ Geolocation. Vui lòng chọn vị trí trên bản đồ.",
      });
      return;
    }

    setLocating(true);
    onLocatingChange?.(true);
    updateStatus({
      type: "info",
      message: "Đang yêu cầu quyền vị trí và lấy tọa độ GPS…",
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
          updateStatus({
            type: "error",
            message: "Không xác định được tọa độ hợp lệ từ GPS.",
          });
          return;
        }

        // Warn if accuracy is low (> 120m)
        if (position.coords.accuracy > 120) {
          updateStatus({
            type: "warning",
            message: `Vị trí GPS có độ chính xác ước tính thấp (±${Math.round(position.coords.accuracy)}m). Vui lòng kiểm tra lại ghim trên bản đồ.`,
          });
        }

        // Center map view immediately
        map.current?.setView([next.latitude, next.longitude], 17);

        // Place marker, update coordinates and run reverse geocoding
        selectPoint.current?.(next, true, "gps");
      },
      (failure) => {
        setLocating(false);
        onLocatingChange?.(false);
        let errorMsg = "Không lấy được vị trí hiện tại. Hãy thử lại hoặc chọn trên bản đồ.";
        if (failure.code === 1) {
          errorMsg = "Bạn chưa cho phép truy cập vị trí. Hãy cấp quyền trong cài đặt trình duyệt hoặc chọn trên bản đồ.";
        } else if (failure.code === 3) {
          errorMsg = "Quá thời gian lấy vị trí GPS (timeout). Vui lòng thử lại hoặc chọn trên bản đồ.";
        } else if (failure.code === 2) {
          errorMsg = "Vị trí GPS hiện không khả dụng. Vui lòng chọn điểm trên bản đồ.";
        }
        updateStatus({
          type: "error",
          message: errorMsg,
        });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  async function search(q: string) {
    if (!q.trim()) return;
    setSearching(true);
    setResults([]);
    try {
      const found = await geocode(q.trim());
      if (!found.length) {
        updateStatus({
          type: "warning",
          message: "Không tìm thấy địa điểm phù hợp. Hãy thử từ khóa khác.",
        });
      } else {
        updateStatus(null);
      }
      setResults(found);
    } catch {
      updateStatus({
        type: "warning",
        message: "Không tìm được địa điểm. Hãy thử lại hoặc chọn trực tiếp trên bản đồ.",
      });
    } finally {
      setSearching(false);
    }
  }

  // Auto-search if addressQuery changes and no point is picked yet
  useEffect(() => {
    if (activePoint || !addressQuery?.trim()) return;
    const timer = setTimeout(() => void search(addressQuery.trim()), 900);
    return () => clearTimeout(timer);
  }, [addressQuery, activePoint]);

  function pickResult(result: SearchResult) {
    selectPoint.current?.(result.point, true, "search_pick");
    map.current?.setView([result.point.latitude, result.point.longitude], 17);
    setResults([]);
    setQuery(result.label);
  }

  return (
    <section className="address-map-picker" aria-label="Chọn điểm giao hàng">
      <div className="address-map-header">
        <strong>Vị trí giao hàng trên bản đồ</strong>
        <button
          type="button"
          className="locate-gps-button"
          disabled={!ready || locating}
          onClick={locate}
        >
          {locating ? "Đang xác định vị trí…" : "Dùng vị trí hiện tại"}
        </button>
      </div>

      <p className="small">
        Bạn có thể nhấn <strong>“Dùng vị trí hiện tại”</strong> để tự động điền
        địa chỉ, hoặc tìm kiếm, chạm lên bản đồ và kéo ghim để điều chỉnh.
      </p>

      {activeStatus && (
        <div
          className={`address-feedback-banner ${activeStatus.type}`}
          role="status"
        >
          {activeStatus.message}
        </div>
      )}

      <div className="address-map-search">
        <input
          type="text"
          placeholder="Nhập địa chỉ để tìm trên bản đồ…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search(query);
            }
          }}
        />
        <button
          type="button"
          className="secondary"
          disabled={searching || !query.trim()}
          onClick={() => void search(query)}
        >
          {searching ? "Đang tìm…" : "Tìm"}
        </button>
      </div>

      {!activePoint && addressQuery?.trim() && (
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

      <div
        ref={container}
        className="address-map"
        aria-label="Bản đồ chọn điểm nhận hàng"
      />

      <div className="address-map-footer">
        <button
          type="button"
          className="text-button"
          disabled={!ready}
          onClick={() => {
            const center = map.current?.getCenter().wrap();
            if (center) {
              const next = coordinates(center.lat, center.lng);
              if (next) selectPoint.current?.(next, true, "map_center");
            }
          }}
        >
          Chọn điểm giữa bản đồ
        </button>
        <p className="small" role="status">
          {activePoint
            ? `Đã chọn: ${activePoint.latitude.toFixed(6)}, ${activePoint.longitude.toFixed(6)}. Kéo ghim để tinh chỉnh.`
            : "Chưa chọn điểm giao hàng. Vui lòng bấm “Dùng vị trí hiện tại” hoặc chọn điểm trên bản đồ."}
        </p>
      </div>

      <input type="hidden" name="viDo" value={activePoint?.latitude ?? ""} />
      <input type="hidden" name="kinhDo" value={activePoint?.longitude ?? ""} />
    </section>
  );
}
