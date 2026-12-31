"""Public .NET V2 adapter; recommendation data is always rechecked live."""
from dataclasses import replace

from app.services.catalog_service import (
    LaravelCatalog, available_product, positive_id, haversine_km,
)


class V2Catalog(LaravelCatalog):
    # Reuse text/store/pagination utilities from the original service. Do not
    # call its Laravel-only batch verification or seller-only /api/lots route.
    def refresh(self, document_id):
        if not isinstance(document_id, str) or not document_id.startswith("product-"):
            return None
        product_id = positive_id(document_id.removeprefix("product-"))
        detail = self._get(f"/api/products/{product_id}")
        if detail is None:
            return None
        if not isinstance(detail, dict) or not isinstance(detail.get("product"), dict) or not isinstance(detail.get("lots"), list):
            raise ValueError("Unexpected V2 product detail contract")
        raw = detail["product"]
        if str(raw.get("maSanPham")) != product_id:
            raise ValueError("V2 returned a different product")
        if raw.get("trangThai") != "ACTIVE":
            return None
        store = self.get_store(raw.get("maCuaHang"))
        # The public detail endpoint already enforces public store/category
        # visibility and returns sellable lots with authoritative price.giaBan.
        return available_product(detail, store=store)

    def batch_verify(self, document_ids):
        valid, rejected = [], []
        for value in document_ids:
            try:
                if not isinstance(value, str) or not value.startswith("product-"):
                    raise ValueError("Invalid document ID")
                positive_id(value.removeprefix("product-"))
                valid.append(value)
            except ValueError:
                rejected.append(value)
        verified, unavailable, errors = self._parallel_refresh(list(dict.fromkeys(valid)))
        return verified, rejected + unavailable, errors

    def search_live_products(self, query=None, limit=20, min_discount=0, sort="featured", lat=None, lng=None):
        # V2 only supports search/category/page/pageSize. Other display filters
        # apply to verified lots here rather than sending unsupported parameters.
        params = {"page": 1, "pageSize": min(100, max(1, limit))}
        if query and query.strip() not in ("*", "thực phẩm", "giảm giá ưu đãi"):
            params["search"] = query.strip()
        data = self._get("/api/products", params)
        if not isinstance(data, dict) or not isinstance(data.get("items"), list):
            raise ValueError("Unexpected V2 product list contract")
        products, _, _ = self.batch_verify([
            "product-" + positive_id(item["maSanPham"]) for item in data["items"]
        ])
        if min_discount:
            products = [p.model_copy(update={"lots": [lot for lot in p.lots if lot.discount_percent >= min_discount]}) for p in products]
            products = [p.model_copy(update={"price": min(lot.price for lot in p.lots)}) for p in products if p.lots]
        if sort == "discount":
            products.sort(key=lambda p: max(lot.discount_percent for lot in p.lots), reverse=True)
        if sort == "nearby" and lat is not None and lng is not None:
            products.sort(key=lambda p: haversine_km(lat, lng, p.store_latitude, p.store_longitude)
                          if p.store_latitude is not None and p.store_longitude is not None else float("inf"))
        return products[:limit]

    def fetch_all(self, search=None):
        # Index metadata must describe the same live lot as its display price.
        snapshot = super().fetch_all(search)
        result = []
        for product in snapshot:
            live = self.refresh(product.id)
            if live:
                lot = live.lots[0]
                result.append(replace(product, price=lot.price, expiry=lot.expiry.isoformat(), lot_id=str(lot.id)))
        return result
