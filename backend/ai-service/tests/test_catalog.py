import unittest
from datetime import datetime, timedelta, timezone

from app.services.catalog_service import LaravelCatalog, Product, available_product


def raw_product(product_id=1):
    return {"maSanPham": product_id, "maCuaHang": "45", "tenSanPham": "Bánh mì",
            "moTa": "<p>Nguyên cám</p>", "tenDanhMuc": "Bánh", "thuongHieu": None,
            "trangThai": "ACTIVE", "giaHienTai": 12000, "soLuongTon": 40}


class CatalogTests(unittest.TestCase):
    def test_stable_document_excludes_price_stock_and_html(self):
        product = Product.from_laravel(raw_product())
        document = product.document()
        self.assertEqual(document["id"], "product-1")
        self.assertEqual(document["description"], "Nguyên cám")
        self.assertNotIn("12000", document["content"])
        self.assertNotIn("giaHienTai", document)

    def test_price_and_expiry_are_metadata_from_the_same_best_lot(self):
        raw = raw_product()
        raw["bestLot"] = {"maLo": 10, "price": 9000, "expiry": "2026-11-01T00:00:00Z"}
        document = Product.from_laravel(raw).document()
        self.assertEqual(document["price"], 9000)
        self.assertEqual(document["expiry"], "2026-11-01T00:00:00Z")
        self.assertEqual(document["lotId"], "10")
        self.assertNotIn("9000", document["content"])
        self.assertNotIn("2026-11-01", document["content"])

    def test_pagination_follows_total_and_rejects_partial_snapshot(self):
        catalog = LaravelCatalog("https://example.test", page_size=1)
        pages = {1: {"page": 1, "total": 2, "items": [raw_product(1)]},
                 2: {"page": 2, "total": 2, "items": [raw_product(2)]}}
        catalog._get = lambda path, params=None: pages[params["page"]]
        self.assertEqual(len(catalog.fetch_all()), 2)
        pages[2]["items"] = []
        with self.assertRaises(ValueError):
            catalog.fetch_all()

    def test_expired_empty_and_ended_rescue_lots_are_excluded(self):
        now = datetime.now(timezone.utc)
        def lot(lot_id, **changes):
            return {"maLo": lot_id, "soLuongTon": 2,
                    "hanSuDung": (now + timedelta(days=1)).isoformat(),
                    "price": {"finalPrice": 10000, "discountPercentage": 10}, **changes}
        detail = {"product": raw_product(), "lots": [
            lot(1, hanSuDung=(now - timedelta(days=1)).isoformat()),
            lot(2, soLuongTon=0),
            lot(3, laGiaiCuuTrongNgay=True, thoiGianGiaiCuuKetThuc=None), lot(4)]}
        result = available_product(detail, now)
        self.assertEqual([x.id for x in result.lots], [4])
        self.assertEqual(result.price, 10000)

    def test_inactive_product_is_unavailable(self):
        raw = raw_product()
        raw["trangThai"] = "INACTIVE"
        self.assertIsNone(available_product({"product": raw, "lots": []}))

    def test_laravel_stock_already_excludes_reservations(self):
        result = available_product({"product": raw_product(), "lots": [
            {"maLo": 1, "soLuongTon": 5, "soLuongGiuCho": 5,
             "hanSuDung": (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(),
             "price": {"finalPrice": 12000}}]})
        self.assertIsNotNone(result)
        self.assertEqual(result.lots[0].stock, 5)
