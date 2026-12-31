import type { Coordinates } from "../features/stores/store-discovery";

export type Ward = { code: string; name: string };
export type Province = { code: string; name: string; wards: Ward[] };

export type NominatimAddress = {
  amenity?: string;
  building?: string;
  shop?: string;
  tourism?: string;
  office?: string;
  leisure?: string;
  emergency?: string;
  historic?: string;
  club?: string;
  craft?: string;
  healthcare?: string;

  house_number?: string;
  road?: string;
  pedestrian?: string;
  footway?: string;
  path?: string;
  cycleway?: string;
  highway?: string;
  alley?: string;
  residential?: string;
  street?: string;

  neighbourhood?: string;
  quarter?: string;
  hamlet?: string;
  isolated_dwelling?: string;

  suburb?: string;
  village?: string;
  town?: string;
  municipality?: string;
  city_block?: string;

  city_district?: string;
  district?: string;
  county?: string;

  city?: string;
  state?: string;
  province?: string;
  state_district?: string;
  region?: string;
  "ISO3166-2-lvl4"?: string;

  country?: string;
  country_code?: string;
  postcode?: string;
};

export type NominatimReverseResult = {
  place_id?: number;
  licence?: string;
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  display_name?: string;
  address?: NominatimAddress;
};

export type AddressMatchConfidence =
  | "full"
  | "province_ward"
  | "province_only"
  | "none";

export type NormalizedAddress = {
  provinceCode: string;
  provinceName: string;
  wardCode: string;
  wardName: string;
  detail: string;
  rawDisplayName: string;
  hasHouseNumber: boolean;
  hasRoad: boolean;
  matchConfidence: AddressMatchConfidence;
};

/** Normalizes Vietnamese text by NFC form, lowercase, and harmonizing tone mark placement
 * between modern and traditional orthography (e.g. 'hòa' vs 'hoà', 'thủy' vs 'thuỷ'). */
export function normalizeVietnamese(text: string): string {
  return (text || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/òa/g, "oà")
    .replace(/óa/g, "oá")
    .replace(/ỏa/g, "oả")
    .replace(/õa/g, "oã")
    .replace(/ọa/g, "oạ")
    .replace(/òe/g, "oè")
    .replace(/óe/g, "oé")
    .replace(/ỏe/g, "oẻ")
    .replace(/õe/g, "oẽ")
    .replace(/ọe/g, "oẹ")
    .replace(/ùy/g, "uỳ")
    .replace(/úy/g, "uý")
    .replace(/ủy/g, "uỷ")
    .replace(/ũy/g, "uỹ")
    .replace(/ụy/g, "uỵ")
    .trim();
}

/** Removes administrative prefixes for province comparison ('Thành phố', 'Tỉnh', 'TP.', etc.). */
export function cleanProvinceName(text: string): string {
  return normalizeVietnamese(text)
    .replace(/^(thành phố|tỉnh|tp\.?|t\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Removes administrative prefixes for ward comparison ('Phường', 'Xã', 'Thị trấn', etc.). */
export function cleanWardName(text: string): string {
  return normalizeVietnamese(text)
    .replace(/^(phường|xã|thị trấn|đặc khu|tt\.?)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Matches candidates against Vietnam provinces catalog. Strict matching with standard aliases. */
export function matchProvince(
  candidates: (string | undefined | null)[],
  catalog: Province[],
): Province | null {
  const filtered = candidates.filter(
    (c): c is string => typeof c === "string" && c.trim().length > 0,
  );

  // Exact cleaned match
  for (const c of filtered) {
    const cleanC = cleanProvinceName(c);
    const found = catalog.find((p) => cleanProvinceName(p.name) === cleanC);
    if (found) return found;
  }

  // Aliases and special cases (e.g. 'Huế' -> 'Thành phố Huế', 'Hồ Chí Minh' -> 'Thành phố Hồ Chí Minh')
  for (const c of filtered) {
    const cleanC = cleanProvinceName(c);
    if (cleanC.includes("huế")) {
      const hue = catalog.find((p) => cleanProvinceName(p.name).includes("huế"));
      if (hue) return hue;
    }
    if (
      cleanC.includes("hồ chí minh") ||
      cleanC === "hcm" ||
      cleanC === "tp hcm" ||
      cleanC === "sài gòn"
    ) {
      const hcm = catalog.find((p) =>
        cleanProvinceName(p.name).includes("hồ chí minh"),
      );
      if (hcm) return hcm;
    }
    if (cleanC.includes("hà nội")) {
      const hn = catalog.find((p) => cleanProvinceName(p.name).includes("hà nội"));
      if (hn) return hn;
    }
    if (cleanC.includes("đà nẵng")) {
      const dn = catalog.find((p) =>
        cleanProvinceName(p.name).includes("đà nẵng"),
      );
      if (dn) return dn;
    }
    if (cleanC.includes("cần thơ")) {
      const ct = catalog.find((p) =>
        cleanProvinceName(p.name).includes("cần thơ"),
      );
      if (ct) return ct;
    }
    if (cleanC.includes("đắc lắc") || cleanC.includes("đắk lắk")) {
      const dl = catalog.find((p) =>
        cleanProvinceName(p.name).includes("đắk lắk"),
      );
      if (dl) return dl;
    }
  }

  return null;
}

/** Matches ward candidates strictly against wards belonging to the matched province.
 * Avoids false-positive fuzzy matches; unrecognised or old merged wards return null. */
export function matchWard(
  candidates: (string | undefined | null)[],
  wards: Ward[],
): Ward | null {
  if (!wards || wards.length === 0) return null;

  const filtered = candidates.filter(
    (c): c is string => typeof c === "string" && c.trim().length > 0,
  );

  // Level 1: Strict cleaned name match (prefix-stripped)
  for (const c of filtered) {
    const cleanC = cleanWardName(c);
    if (!cleanC) continue;
    const found = wards.find((w) => cleanWardName(w.name) === cleanC);
    if (found) return found;
  }

  // Level 2: Exact full name match (including prefix)
  for (const c of filtered) {
    const normC = normalizeVietnamese(c);
    if (!normC) continue;
    const found = wards.find((w) => normalizeVietnamese(w.name) === normC);
    if (found) return found;
  }

  return null;
}

/** Extracts clean street detail (house number + road name), strictly ignoring POI/amenity names. */
export function extractStreetDetail(result: NominatimReverseResult): {
  detail: string;
  hasHouseNumber: boolean;
  hasRoad: boolean;
} {
  const addr = result.address || {};
  const houseNumber = (addr.house_number || "").trim();
  const road = (
    addr.road ||
    addr.street ||
    addr.pedestrian ||
    addr.footway ||
    addr.path ||
    addr.highway ||
    addr.alley ||
    addr.residential ||
    ""
  ).trim();

  let detail = "";
  if (houseNumber && road) {
    // Avoid repeating house number if the road name already begins with it (e.g. '80/32 Gò Dầu')
    if (road.toLowerCase().startsWith(houseNumber.toLowerCase())) {
      detail = road;
    } else {
      detail = `${houseNumber} ${road}`;
    }
  } else if (road) {
    detail = road;
  } else if (houseNumber) {
    detail = houseNumber;
  }

  return {
    detail,
    hasHouseNumber: Boolean(houseNumber),
    hasRoad: Boolean(road),
  };
}

/** Normalizes a Nominatim reverse geocode response into structured components
 * against the system's 2-tier administrative catalog. */
export function normalizeAddressComponents(
  result: NominatimReverseResult,
  catalog: Province[],
): NormalizedAddress {
  const addr = result.address || {};
  const displayName = result.display_name || "";

  // Split display_name segments as secondary candidates
  const displaySegments = displayName
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const provinceCandidates = [
    addr.city,
    addr.state,
    addr.province,
    addr.state_district,
    addr.county,
    addr.region,
    ...displaySegments.slice(-3),
  ];

  const wardCandidates = [
    addr.suburb,
    addr.quarter,
    addr.village,
    addr.hamlet,
    addr.town,
    addr.city_block,
    ...displaySegments,
  ];

  const matchedProvince = matchProvince(provinceCandidates, catalog);
  const matchedWard = matchedProvince
    ? matchWard(wardCandidates, matchedProvince.wards)
    : null;
  const streetInfo = extractStreetDetail(result);

  let matchConfidence: AddressMatchConfidence = "none";
  if (matchedProvince && matchedWard && streetInfo.hasRoad) {
    matchConfidence = "full";
  } else if (matchedProvince && matchedWard) {
    matchConfidence = "province_ward";
  } else if (matchedProvince) {
    matchConfidence = "province_only";
  }

  return {
    provinceCode: matchedProvince?.code ?? "",
    provinceName: matchedProvince?.name ?? "",
    wardCode: matchedWard?.code ?? "",
    wardName: matchedWard?.name ?? "",
    detail: streetInfo.detail,
    rawDisplayName: displayName,
    hasHouseNumber: streetInfo.hasHouseNumber,
    hasRoad: streetInfo.hasRoad,
    matchConfidence,
  };
}

/** Free, keyless reverse geocoding via OSM Nominatim with accept-language=vi.
 * Does not pass forbidden browser headers like User-Agent.
 * Includes a 12-second safeguard timeout. */
export async function reverseGeocode(
  point: Coordinates,
  signal?: AbortSignal,
): Promise<NominatimReverseResult> {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${point.latitude}&lon=${point.longitude}&accept-language=vi`;

  // Create internal timeout if caller signal does not have one
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), 12000);

  const onExternalAbort = () => timeoutController.abort();
  if (signal) {
    signal.addEventListener("abort", onExternalAbort);
  }

  try {
    const response = await fetch(url, {
      signal: timeoutController.signal,
    });
    if (!response.ok) {
      throw new Error(`Lỗi kết nối dịch vụ định vị (${response.status}).`);
    }
    const data = (await response.json()) as NominatimReverseResult;
    if (!data || (!data.display_name && !data.address)) {
      throw new Error("Không xác định được địa chỉ từ tọa độ này.");
    }
    return data;
  } finally {
    clearTimeout(timer);
    if (signal) {
      signal.removeEventListener("abort", onExternalAbort);
    }
  }
}
