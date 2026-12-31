import unittest

from manage import compare_catalog


class VerificationTests(unittest.TestCase):
    def test_reports_missing_extra_and_demo_keys_separately(self):
        result = compare_catalog({"product-1", "product-2"}, {
            "product-1": {"price": 10000, "expiry": "2026-11-01", "lotId": "9"},
            "product-3": {}, "demo-product-001": {}, "other-document": {}})
        self.assertEqual(result["missing_ids"], ["product-2"])
        self.assertEqual(result["extra_owned_ids"], ["product-3"])
        self.assertEqual(result["demo_ids"], ["demo-product-001"])
        self.assertEqual(result["products_with_price_and_expiry"], 1)
