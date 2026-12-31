import copy
import unittest
from app.services.v2_catalog import V2Catalog


class V2Tests(unittest.TestCase):
    def setUp(self):
        self.catalog = V2Catalog("http://localhost:5099")
        self.calls = []
        self.detail = {
            "product": {"maSanPham": 7, "maCuaHang": 3, "tenSanPham": "Sữa tươi", "trangThai": "ACTIVE"},
            "lots": [
                {"maLo": 1, "hanSuDung": "2099-01-01T00:00:00Z", "soLuongTon": 2, "price": {"giaBan": 12000, "phanTramGiam": 10}},
                {"maLo": 2, "hanSuDung": "2099-01-01T00:00:00Z", "soLuongTon": 3, "price": {"giaBan": 9000, "phanTramGiam": 30}},
            ],
        }
        def get(path, params=None):
            self.calls.append((path, params))
            if path == "/api/products/7": return copy.deepcopy(self.detail)
            if path == "/api/stores/3": return {"maCuaHang": 3, "tenCuaHang": "Shop V2", "viDo": 10.8, "kinhDo": 106.6}
            if path == "/api/products": return {"page": 1, "total": 1, "items": [self.detail["product"]]}
            self.fail("Unsupported API request: " + path)
        self.catalog._get = get

    def tearDown(self):
        self.catalog.close()

    def test_uses_public_detail_and_v2_prices_not_seller_lots(self):
        product = self.catalog.refresh("product-7")
        self.assertEqual(product.price, 9000)
        self.assertEqual(product.lots[0].stock, 3)
        self.assertEqual(product.store_name, "Shop V2")
        self.assertEqual([p for p, _ in self.calls], ["/api/products/7", "/api/stores/3"])

    def test_zero_stock_expired_lots_and_inactive_products_are_not_recommended(self):
        self.detail["lots"][0]["soLuongTon"] = 0
        self.detail["lots"][1]["hanSuDung"] = "2000-01-01T00:00:00Z"
        self.assertIsNone(self.catalog.refresh("product-7"))
        self.detail["product"]["trangThai"] = "INACTIVE"
        self.assertIsNone(self.catalog.refresh("product-7"))

    def test_batch_uses_get_verification_and_rejects_invalid_ids(self):
        verified, rejected, errors = self.catalog.batch_verify(["product-7", "product-7", "../bad", "product-0"])
        self.assertEqual(len(verified), 1)
        self.assertEqual(errors, 0)
        self.assertEqual(rejected, ["../bad", "product-0"])

    def test_discount_filter_is_applied_to_actual_v2_lots(self):
        products = self.catalog.search_live_products("sữa", min_discount=20, sort="discount")
        self.assertEqual([lot.id for lot in products[0].lots], [2])
        self.assertEqual(products[0].price, 9000)
        self.assertEqual(self.calls[0][1], {"page": 1, "pageSize": 20, "search": "sữa"})

    def test_wrong_product_from_api_is_rejected(self):
        self.detail["product"]["maSanPham"] = 8
        with self.assertRaises(ValueError): self.catalog.refresh("product-7")

    def test_sync_metadata_uses_price_expiry_and_id_from_the_same_v2_lot(self):
        product = self.catalog.fetch_all()[0]
        self.assertEqual(product.price, 9000)
        self.assertEqual(product.lot_id, "2")
