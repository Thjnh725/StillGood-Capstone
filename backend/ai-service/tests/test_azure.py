import unittest
from types import SimpleNamespace

from app.services.azure_service import AzureProducts


class AzureTests(unittest.TestCase):
    def test_partial_batch_failure_is_not_silent(self):
        with self.assertRaises(RuntimeError):
            AzureProducts._check([SimpleNamespace(key="product-1", succeeded=True),
                                  SimpleNamespace(key="product-2", succeeded=False)])

    def test_snapshot_avoids_small_unordered_pages(self):
        search = AzureProducts.__new__(AzureProducts)
        docs = [{"id": "product-1"}, {"id": "product-2"}]
        def query(**kwargs):
            return docs if kwargs.get("top") == 1000 else docs[:1]
        search.client = SimpleNamespace(search=query)
        self.assertEqual(set(search.snapshot()), {"product-1", "product-2"})

    def test_snapshot_excludes_seen_ids_beyond_one_thousand(self):
        search = AzureProducts.__new__(AzureProducts)
        docs = [{"id": f"product-{i}"} for i in range(1001)]
        calls = []
        def query(**kwargs):
            calls.append(kwargs)
            if kwargs["filter"] is None:
                return docs[:1000]
            self.assertIn("product-0", kwargs["filter"])
            self.assertIn("product-999", kwargs["filter"])
            return docs[1000:]
        search.client = SimpleNamespace(search=query)
        self.assertEqual(len(search.snapshot()), 1001)
        self.assertEqual(len(calls), 2)
