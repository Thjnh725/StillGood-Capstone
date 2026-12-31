import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

from tests.test_catalog import raw_product
from app.services.catalog_service import Product, available_product
from app.services.sync_service import SyncService, DEMO_IDS
from app.services.chat_service import ChatService
from app.schemas.chat import ChatRequest


class FakeSearch:
    def __init__(self):
        self.docs = {key: {"id": key, "content": "demo"} for key in DEMO_IDS}
        self.deleted = []
        self.fail = False
    def snapshot(self):
        return dict(self.docs)
    def upload(self, docs):
        if self.fail:
            raise RuntimeError("batch failure")
        self.docs.update({d["id"]: d for d in docs})
    def delete(self, ids):
        self.deleted.extend(ids)
        for key in ids:
            self.docs.pop(key, None)
    def merge(self, docs):
        for doc in docs:
            self.docs[doc["id"]].update(doc)
    def retrieve(self, question, vector, top):
        return [{"id": "product-1", "name": "Bánh mì"}]


class FakeAI:
    def embed(self, texts, **kwargs):
        return [[0.1] * 1536 for _ in texts]
    def select(self, question, products):
        return SimpleNamespace(product_ids=["invented"], intent="recommendation")


class ServiceTests(unittest.TestCase):
    def test_sync_removes_only_demo_ids_and_owned_stale_ids(self):
        search = FakeSearch()
        search.docs["someone-elses-document"] = {"content": "keep"}
        catalog = SimpleNamespace(fetch_all=lambda: [Product.from_laravel(raw_product())])
        service = SyncService(catalog, search, FakeAI())
        report = service.run(remove_demos=True)
        self.assertEqual(report.indexed, 1)
        self.assertEqual(set(search.deleted), set(DEMO_IDS))
        self.assertIn("someone-elses-document", search.docs)
        self.assertEqual(service.run().unchanged, 1)

    def test_failed_upload_never_deletes_demo_documents(self):
        search = FakeSearch()
        search.fail = True
        catalog = SimpleNamespace(fetch_all=lambda: [Product.from_laravel(raw_product())])
        with self.assertRaises(RuntimeError):
            SyncService(catalog, search, FakeAI()).run(remove_demos=True)
        self.assertEqual(search.deleted, [])

    def test_metadata_changes_do_not_regenerate_embedding(self):
        search = FakeSearch()
        raw = raw_product()
        raw["bestLot"] = {"maLo": 1, "price": 9000, "expiry": "2026-11-01T00:00:00Z"}
        catalog = SimpleNamespace(fetch_all=lambda: [Product.from_laravel(raw)])
        ai = FakeAI()
        service = SyncService(catalog, search, ai)
        service.run()
        ai.embed = lambda *args: self.fail("metadata-only update must not re-embed")
        raw["bestLot"]["price"] = 8000
        report = service.run()
        self.assertEqual(search.docs["product-1"]["price"], 8000)
        self.assertEqual(report.metadata_updated, 1)

    def test_empty_upstream_snapshot_does_not_erase_managed_catalog(self):
        search = FakeSearch()
        search.docs["product-1"] = {"content": "real"}
        catalog = SimpleNamespace(fetch_all=lambda: [])
        with self.assertRaises(ValueError):
            SyncService(catalog, search, FakeAI()).run(remove_demos=True)
        self.assertEqual(search.deleted, [])

    def test_unknown_llm_id_is_rejected(self):
        product = live_product()
        catalog = SimpleNamespace(refresh=lambda key: product)
        with self.assertRaises(ValueError):
            ChatService(catalog, FakeSearch(), FakeAI()).ask(ChatRequest(question="bánh"))

    def test_no_live_candidates_skips_llm(self):
        ai = FakeAI()
        ai.select = lambda *args: self.fail("must not call LLM")
        catalog = SimpleNamespace(refresh=lambda key: None)
        result = ChatService(catalog, FakeSearch(), ai).ask(ChatRequest(question="bánh"))
        self.assertEqual(result.products, [])
        self.assertIn("chưa tìm thấy", result.answer.lower())

    def test_answer_uses_only_live_prices_and_verified_sources(self):
        ai = FakeAI()
        ai.select = lambda *args: SimpleNamespace(product_ids=["product-1"], intent="price")
        catalog = SimpleNamespace(refresh=lambda key: live_product())
        result = ChatService(catalog, FakeSearch(), ai).ask(ChatRequest(question="giá bánh"))
        self.assertEqual([p.id for p in result.products], ["product-1"])
        self.assertIn("12.000 đồng", result.answer)
        self.assertEqual(result.products[0].url, "https://store.example.test/san-pham/1")

    def test_explicit_budget_filters_before_llm(self):
        ai = FakeAI()
        ai.select = lambda *args: self.fail("must not call LLM")
        catalog = SimpleNamespace(refresh=lambda key: live_product())
        result = ChatService(catalog, FakeSearch(), ai).ask(
            ChatRequest(question="bánh", max_price=10000))
        self.assertEqual(result.products, [])

    def test_deadlines_are_rechecked_after_model_latency(self):
        for deadline in ("expiry", "rescue_ends_at"):
            with self.subTest(deadline=deadline):
                product = live_product()
                now = datetime.now(timezone.utc)
                product.lots[0] = product.lots[0].model_copy(
                    update={deadline: now + timedelta(seconds=1)})
                class Clock:
                    @classmethod
                    def now(cls, tz=None):
                        return cls.current
                Clock.current = now
                ai = FakeAI()
                def select(*args):
                    Clock.current = now + timedelta(seconds=5)
                    return SimpleNamespace(product_ids=["product-1"], intent="price")
                ai.select = select
                catalog = SimpleNamespace(refresh=lambda key: product)
                with patch("app.services.chat_service.datetime", Clock):
                    result = ChatService(catalog, FakeSearch(), ai).ask(ChatRequest(question="bánh"))
                self.assertEqual(result.products, [])

    def test_location_aware_chat_calculates_distance_and_sorts_proximity(self):
        ai = FakeAI()
        ai.select = lambda *args: SimpleNamespace(product_ids=["product-1", "product-2"], intent="recommendation")

        # p1: Store in HCMC (~0km away from user)
        p1 = live_product()
        p1.id = "product-1"
        p1.store_name = "Shop Quận 1"
        p1.store_address = "123 Lê Lợi, Q1"
        p1.store_latitude = 10.7769
        p1.store_longitude = 106.7009

        # p2: Store in Da Nang (~600km away)
        p2 = live_product()
        p2.id = "product-2"
        p2.store_name = "Shop Đà Nẵng"
        p2.store_address = "456 Bạch Đằng, ĐN"
        p2.store_latitude = 16.0544
        p2.store_longitude = 108.2022

        class MultiSearch(FakeSearch):
            def retrieve(self, question, vector, top, **kwargs):
                return [{"id": "product-2", "name": "Bánh ĐN"}, {"id": "product-1", "name": "Bánh Q1"}]

        catalog = SimpleNamespace(refresh=lambda key: p1 if key == "product-1" else p2)
        service = ChatService(catalog, MultiSearch(), ai)

        from app.schemas.chat import UserLocation
        # User at District 1, HCMC
        user_loc = UserLocation(latitude=10.7769, longitude=106.7009)
        result = ChatService(catalog, MultiSearch(), ai).ask(
            ChatRequest(question="Có bánh nào gần tôi không?", user_location=user_loc)
        )
        self.assertEqual(len(result.products), 2)
        # Closer shop (product-1) must be ranked first
        self.assertEqual(result.products[0].id, "product-1")
        self.assertEqual(result.products[0].store.name, "Shop Quận 1")
        self.assertEqual(result.products[0].store.distance_km, 0.0)
        self.assertIn("gần bạn", result.answer.lower())
        self.assertNotIn("API Laravel", result.answer)
        self.assertNotIn("product-1", result.answer)

        # Testing with radius filter (e.g. radius_km = 10 -> excludes Da Nang)
        ai_radius = FakeAI()
        ai_radius.select = lambda *args: SimpleNamespace(product_ids=["product-1"], intent="recommendation")
        result_radius = ChatService(catalog, MultiSearch(), ai_radius).ask(
            ChatRequest(question="Bánh gần tôi 10km", user_location=user_loc, radius_km=10.0)
        )
        self.assertEqual(len(result_radius.products), 1)
        self.assertEqual(result_radius.products[0].id, "product-1")

    def test_location_intent_without_coordinates_prompts_user(self):
        ai = FakeAI()
        # When no candidates are found for location intent
        catalog = SimpleNamespace(refresh=lambda key: None)
        result = ChatService(catalog, FakeSearch(), ai).ask(
            ChatRequest(question="Có shop nào gần tôi bán sữa không?")
        )
        self.assertEqual(result.products, [])
        self.assertIn("chia sẻ vị trí", result.answer)



def live_product():
    return available_product({"product": raw_product(), "lots": [
        {"maLo": 5, "soLuongTon": 10,
         "hanSuDung": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat(),
         "price": {"finalPrice": 12000, "discountPercentage": 0}}]})
