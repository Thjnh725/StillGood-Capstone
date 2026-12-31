import html
import logging
import math
import re
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from datetime import datetime, timezone

import requests
from pydantic import BaseModel

logger = logging.getLogger(__name__)


def clean_text(value, limit=6000):
    return " ".join(html.unescape(re.sub(r"<[^>]+>", " ", str(value or ""))).split())[:limit]


def positive_id(value):
    value = str(value)
    if not value.isascii() or not value.isdigit() or int(value) < 1:
        raise ValueError("Invalid Laravel product/store ID")
    return str(int(value))


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate the great-circle distance between two points in kilometers."""
    r = 6371.0  # Earth's radius in kilometers
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (math.sin(delta_phi / 2.0) ** 2 +
         math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2)
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return r * c


def make_geo_point(latitude: float | None, longitude: float | None) -> dict | None:
    """Format GeoJSON Point [longitude, latitude] for Azure AI Search Edm.GeographyPoint."""
    if latitude is None or longitude is None:
        return None
    try:
        lat = float(latitude)
        lon = float(longitude)
        if not math.isfinite(lat) or not math.isfinite(lon):
            return None
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            return None
        # GeoJSON order is ALWAYS [longitude, latitude]
        return {
            "type": "Point",
            "coordinates": [lon, lat]
        }
    except (ValueError, TypeError):
        return None


@dataclass
class StoreInfo:
    id: int
    name: str
    address: str | None = None
    latitude: float | None = None
    longitude: float | None = None

    def geo_point(self) -> dict | None:
        return make_geo_point(self.latitude, self.longitude)


@dataclass
class Product:
    id: str
    name: str
    description: str
    category: str
    brand: str
    store_id: str
    price: float | None = None
    expiry: str | None = None
    lot_id: str | None = None
    store_name: str | None = None
    store_address: str | None = None
    store_latitude: float | None = None
    store_longitude: float | None = None

    @classmethod
    def from_laravel(cls, raw, store: StoreInfo | None = None):
        name = clean_text(raw.get("tenSanPham"), 500)
        if not name:
            raise ValueError("Product has no name")
        best = raw.get("bestLot") or {}
        price = best.get("price")
        if price is not None:
            price = float(price)
            if not math.isfinite(price) or price < 0:
                raise ValueError("Invalid catalog price")
        expiry = best.get("expiry", best.get("hanSuDung"))
        if expiry is not None and parse_date(expiry) is None:
            raise ValueError("Invalid catalog expiry")
        lot_id = best.get("maLo", best.get("id"))
        store_id = positive_id(raw["maCuaHang"])

        s_name = store.name if store else clean_text(raw.get("tenCuaHang")) or None
        s_addr = store.address if store else clean_text(raw.get("diaChiCuaHang")) or None
        s_lat = store.latitude if store else raw.get("viDo")
        s_lon = store.longitude if store else raw.get("kinhDo")

        if s_lat is not None:
            try:
                s_lat = float(s_lat)
                if not math.isfinite(s_lat) or not (-90 <= s_lat <= 90):
                    s_lat = None
            except (ValueError, TypeError):
                s_lat = None

        if s_lon is not None:
            try:
                s_lon = float(s_lon)
                if not math.isfinite(s_lon) or not (-180 <= s_lon <= 180):
                    s_lon = None
            except (ValueError, TypeError):
                s_lon = None

        return cls("product-" + positive_id(raw["maSanPham"]), name,
                   clean_text(raw.get("moTa")), clean_text(raw.get("tenDanhMuc"), 300),
                   clean_text(raw.get("thuongHieu"), 300), store_id,
                   price, expiry, positive_id(lot_id) if lot_id is not None else None,
                   s_name, s_addr, s_lat, s_lon)

    def document(self):
        content = "\n".join([f"Tên sản phẩm: {self.name}", f"Mô tả: {self.description}",
                             f"Danh mục: {self.category}", f"Thương hiệu: {self.brand}"])
        doc = {
            "id": self.id, "name": self.name, "description": self.description,
            "category": self.category, "brand": self.brand,
            "storeId": self.store_id, "content": content,
            "price": self.price, "expiry": self.expiry, "lotId": self.lot_id,
            "storeName": self.store_name,
            "storeAddress": self.store_address,
            "storeLocation": make_geo_point(self.store_latitude, self.store_longitude),
        }
        return doc


class LiveLot(BaseModel):
    id: int
    price: float
    stock: int
    expiry: datetime
    discount_percent: float
    rescue_ends_at: datetime | None = None


class LiveProduct(BaseModel):
    id: str
    name: str
    store_id: str
    content: str
    price: float
    lots: list[LiveLot]
    checked_at: datetime
    store_name: str | None = None
    store_address: str | None = None
    store_latitude: float | None = None
    store_longitude: float | None = None


def parse_date(value):
    if not value:
        return None
    try:
        result = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return result if result.tzinfo else result.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def available_product(detail, now=None, store: StoreInfo | None = None):
    # Support both available_product(detail, now) and available_product(detail, store=..., now=...)
    if isinstance(now, StoreInfo):
        store, now = now, None
    now = now or datetime.now(timezone.utc)
    raw = detail["product"]
    if raw.get("trangThai") != "ACTIVE":
        return None
    product = Product.from_laravel(raw, store=store)
    lots = []
    for lot in detail.get("lots", []):
        expiry = parse_date(lot.get("hanSuDung"))
        rescue_end = parse_date(lot.get("thoiGianGiaiCuuKetThuc"))
        if (lot.get("trangThai", "ACTIVE") != "ACTIVE" or lot.get("isSellable") is False
                or not expiry or expiry <= now):
            continue
        if lot.get("laGiaiCuuTrongNgay") and (not rescue_end or rescue_end <= now):
            continue
        # Laravel checkout already decrements SoLuongTon when reserving a unit.
        stock = int(lot.get("soLuongTon", 0))
        pricing = lot.get("price") or {}
        price = pricing.get("finalPrice", pricing.get("giaBan"))
        discount = float(pricing.get("discountPercentage", pricing.get("phanTramGiam", 0)))
        if stock <= 0 or price is None:
            continue
        price = float(price)
        if not math.isfinite(price) or price < 0 or not math.isfinite(discount):
            continue
        lots.append(LiveLot(id=int(lot["maLo"]), price=price, stock=stock,
                            expiry=expiry, discount_percent=discount,
                            rescue_ends_at=rescue_end if lot.get("laGiaiCuuTrongNgay") else None))
    if not lots:
        return None
    lots.sort(key=lambda lot: (lot.price, lot.expiry))
    return LiveProduct(id=product.id, name=product.name, store_id=product.store_id,
                       content=product.document()["content"],
                       price=lots[0].price, lots=lots, checked_at=now,
                       store_name=product.store_name, store_address=product.store_address,
                       store_latitude=product.store_latitude, store_longitude=product.store_longitude)


class LaravelCatalog:
    def __init__(self, base_url, timeout=15, page_size=100, max_pages=200):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.page_size = page_size
        self.max_pages = max_pages
        self.session = requests.Session()
        self.session.headers.update({"Accept": "application/json", "User-Agent": "StillGood-AI/1.0"})
        # Cache stores with TTL (5 minutes)
        self._store_cache: dict[int, tuple[StoreInfo | None, float]] = {}

    def _get(self, path, params=None):
        response = self.session.get(self.base_url + path, params=params, timeout=self.timeout)
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.json()

    def _post(self, path, json_data=None):
        response = self.session.post(self.base_url + path, json=json_data, timeout=self.timeout)
        if response.status_code == 404:
            return None
        response.raise_for_status()
        return response.json()

    def get_store(self, store_id: int | str) -> StoreInfo | None:
        try:
            s_id = int(positive_id(store_id))
        except (ValueError, TypeError):
            return None
        now = time.time()
        if s_id in self._store_cache:
            entry, cached_at = self._store_cache[s_id]
            if now - cached_at < 300:  # 5 minutes TTL
                return entry

        try:
            data = self._get(f"/api/stores/{s_id}")
        except Exception:
            data = None

        if not data or not isinstance(data, dict):
            self._store_cache[s_id] = (None, now)
            return None

        name = clean_text(data.get("name") or data.get("tenCuaHang")) or f"Cửa hàng #{s_id}"
        addr = clean_text(data.get("address") or data.get("diaChi")) or None
        lat = data.get("latitude") if data.get("latitude") is not None else data.get("viDo")
        lon = data.get("longitude") if data.get("longitude") is not None else data.get("kinhDo")

        parsed_lat = None
        parsed_lon = None
        if lat is not None and lon is not None:
            try:
                plat = float(lat)
                plon = float(lon)
                if math.isfinite(plat) and math.isfinite(plon) and (-90 <= plat <= 90) and (-180 <= plon <= 180):
                    parsed_lat = plat
                    parsed_lon = plon
            except (ValueError, TypeError):
                pass

        info = StoreInfo(id=s_id, name=name, address=addr, latitude=parsed_lat, longitude=parsed_lon)
        self._store_cache[s_id] = (info, now)
        return info

    def fetch_all(self, search=None):
        products = {}
        expected = None
        for page in range(1, self.max_pages + 1):
            data = self._get("/api/products", {"page": page, "pageSize": self.page_size,
                                                **({"search": search} if search else {})})
            if not isinstance(data, dict) or not isinstance(data.get("items"), list):
                raise ValueError("Unexpected Laravel pagination contract")
            total = data.get("total")
            if not isinstance(total, int) or total < 0 or data.get("page") != page:
                raise ValueError("Invalid Laravel pagination metadata")
            if expected is None:
                expected = total
            if total != expected:
                raise ValueError("Catalog changed during pagination; retry sync")
            for raw in data["items"]:
                store_id = raw.get("maCuaHang")
                store = self.get_store(store_id) if store_id else None
                product = Product.from_laravel(raw, store=store)
                if product.id in products:
                    raise ValueError("Duplicate product across pages; retry sync")
                products[product.id] = product
            if len(products) == expected:
                return list(products.values())
            if not data["items"] or len(products) > expected:
                raise ValueError("Incomplete Laravel catalog snapshot")
        raise ValueError("Catalog exceeded configured pagination limit")

    def refresh(self, document_id):
        if not document_id.startswith("product-"):
            return None
        product_id = positive_id(document_id.removeprefix("product-"))
        detail = self._get(f"/api/products/{product_id}")
        if not detail:
            return None
        product_raw = detail.get("product")
        if not product_raw:
            return None
        product = Product.from_laravel(product_raw)
        if product.id != document_id:
            raise ValueError("Laravel returned the wrong product")

        # Fast verification: Check status directly or via quick search
        if product_raw.get("trangThai") != "ACTIVE":
            return None

        # Fetch lots
        lots = self._get("/api/lots", {"productId": product_id})
        if not isinstance(lots, list):
            raise ValueError("Unexpected Laravel lots contract")
        if any(str(lot.get("maSanPham")) != product_id for lot in lots):
            raise ValueError("Laravel returned lots for a different product")

        store_id = product_raw.get("maCuaHang")
        store = self.get_store(store_id) if store_id else None

        return available_product({"product": product_raw, "lots": lots}, store=store)

    def _parallel_refresh(self, doc_ids: list[str]) -> tuple[list[LiveProduct], list[str], int]:
        def verify_one(doc_id):
            try:
                p = self.refresh(doc_id)
                return (doc_id, p, None)
            except Exception as e:
                return (doc_id, None, e)

        verified = []
        rejected = []
        api_errors = 0
        workers = min(10, max(1, len(doc_ids)))
        with ThreadPoolExecutor(max_workers=workers) as executor:
            futures = [executor.submit(verify_one, doc_id) for doc_id in doc_ids]
            for fut in as_completed(futures):
                doc_id, p, err = fut.result()
                if err is not None:
                    api_errors += 1
                elif p is not None:
                    verified.append(p)
                else:
                    rejected.append(doc_id)
        return (verified, rejected, api_errors)

    def batch_verify(self, document_ids: list[str]) -> tuple[list[LiveProduct], list[str], int]:
        """
        Batch verify multiple product IDs against Laravel.
        Returns: (verified_products, rejected_ids, api_error_count)
        """
        valid_doc_ids = [d for d in document_ids if isinstance(d, str) and d.startswith("product-")]
        if not valid_doc_ids:
            return ([], document_ids, 0)

        # Call POST /api/products/batch-verify
        try:
            data = self._post("/api/products/batch-verify", {"productIds": valid_doc_ids})
        except Exception as exc:
            logger.warning("[CATALOG] batch-verify request failed: %s; falling back to parallel refresh", type(exc).__name__)
            return self._parallel_refresh(valid_doc_ids)

        if data is None or not isinstance(data, dict):
            # Endpoint 404 or unexpected format, fallback to parallel refresh
            return self._parallel_refresh(valid_doc_ids)

        now = datetime.now(timezone.utc)
        verified_products = []
        for item in data.get("verified", []):
            lots = []
            for l in item.get("lots", []):
                expiry = parse_date(l.get("expiry") or l.get("hanSuDung"))
                rescue_end = parse_date(l.get("rescue_ends_at") or l.get("rescueEndsAt"))
                if not expiry or expiry <= now:
                    continue
                price = float(l.get("price", 0))
                stock = int(l.get("stock", l.get("soLuongTon", 0)))
                if price <= 0 or stock <= 0:
                    continue
                lots.append(LiveLot(
                    id=int(l["id"]),
                    price=price,
                    stock=stock,
                    expiry=expiry,
                    discount_percent=float(l.get("discount_percent", l.get("discountPercentage", 0.0))),
                    rescue_ends_at=rescue_end
                ))
            if not lots:
                continue

            lots.sort(key=lambda lot: (lot.price, lot.expiry))
            verified_products.append(LiveProduct(
                id=item["id"],
                name=item["name"],
                store_id=str(item.get("storeId", "")),
                content=item.get("content", ""),
                price=lots[0].price,
                lots=lots,
                checked_at=parse_date(item.get("checkedAt")) or now,
                store_name=item.get("storeName"),
                store_address=item.get("storeAddress"),
                store_latitude=item.get("storeLatitude"),
                store_longitude=item.get("storeLongitude"),
            ))

        rejected_ids = data.get("rejected", [])
        return (verified_products, rejected_ids, 0)

    def search_live_products(
        self,
        query: str | None = None,
        limit: int = 20,
        min_discount: int = 0,
        sort: str = "featured",
        lat: float | None = None,
        lng: float | None = None,
    ) -> list[LiveProduct]:
        """
        Direct catalog search on Laravel across the entire database,
        supporting geo-sorting (lat/lng) and keyword filtering.
        """
        try:
            params = {"page": 1, "pageSize": limit, "sort": sort}
            if lat is not None and lng is not None:
                params["lat"] = lat
                params["lng"] = lng
                if sort == "featured":
                    params["sort"] = "nearby"
            if query and query.strip() and query.strip() not in ("giảm giá ưu đãi", "thực phẩm", "*"):
                params["search"] = query.strip()
            if min_discount > 0:
                params["minDiscount"] = min_discount
            data = self._get("/api/products", params)
            if not data or not isinstance(data.get("items"), list):
                return []
            doc_ids = ["product-" + str(p["maSanPham"]) for p in data["items"] if "maSanPham" in p]
            verified, _, _ = self.batch_verify(doc_ids)
            return verified
        except Exception as exc:
            logger.warning("[CATALOG] search_live_products failed for query '%s': %s", query, type(exc).__name__)
            return []

    def close(self):
        self.session.close()
