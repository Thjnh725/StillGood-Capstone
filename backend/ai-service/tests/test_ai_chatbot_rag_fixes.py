import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch, MagicMock

from app.schemas.chat import ChatRequest, ChatResponse, UserLocation
from app.services.catalog_service import LiveProduct, LiveLot, StoreInfo
from app.services.chat_service import ChatService, NO_MATCH, NO_LOCATION_PROMPT, SYSTEM_ERROR_MSG
from app.services.query_parser import (
    classify_intent,
    parse_price_constraint,
    parse_discount_constraint,
    extract_constraints,
)


def make_test_lot(lot_id=1, price=20000.0, stock=10, discount_percent=0.0, days_valid=5, rescue_hours=None):
    now = datetime.now(timezone.utc)
    rescue_end = now + timedelta(hours=rescue_hours) if rescue_hours else None
    return LiveLot(
        id=lot_id,
        price=price,
        stock=stock,
        expiry=now + timedelta(days=days_valid),
        discount_percent=discount_percent,
        rescue_ends_at=rescue_end
    )


def make_test_product(prod_id="product-1", name="Bánh mì que Pháp", store_id="1", price=20000.0,
                      discount_percent=0.0, store_name="Cửa Hàng Tiện Lợi", lat=10.7769, lon=106.7009):
    lot = make_test_lot(lot_id=101, price=price, stock=20, discount_percent=discount_percent)
    return LiveProduct(
        id=prod_id,
        name=name,
        store_id=store_id,
        content=f"Tên sản phẩm: {name}\nCửa hàng: {store_name}",
        price=price,
        lots=[lot],
        checked_at=datetime.now(timezone.utc),
        store_name=store_name,
        store_address="123 Lê Lợi, Q1",
        store_latitude=lat,
        store_longitude=lon,
    )


class MockSearch:
    def __init__(self, hits=None):
        self._hits = hits or []
        self.retrieve_calls = []

    def retrieve(self, question, vector, top, **kwargs):
        self.retrieve_calls.append({"question": question, "top": top, "kwargs": kwargs})
        return self._hits[:top]


class MockAI:
    def __init__(self, selected_ids=None, intent="recommendation"):
        self.selected_ids = selected_ids
        self.intent = intent
        self.embed_calls = []
        self.select_calls = []

    def embed(self, texts, **kwargs):
        self.embed_calls.append(texts)
        return [[0.05] * 1536 for _ in texts]

    def select(self, question, products):
        self.select_calls.append({"question": question, "products": products})
        ids = self.selected_ids if self.selected_ids is not None else [p.id for p in products[:5]]
        return SimpleNamespace(product_ids=ids, intent=self.intent)


class MockCatalog:
    def __init__(self, products_map=None, fallback_map=None, simulate_batch_error=False, simulate_refresh_error=False):
        self.products_map = products_map or {}
        self.fallback_map = fallback_map or {}
        self.simulate_batch_error = simulate_batch_error
        self.simulate_refresh_error = simulate_refresh_error
        self.batch_verify_calls = []
        self.refresh_calls = []
        self.search_live_calls = []

    def batch_verify(self, doc_ids):
        self.batch_verify_calls.append(doc_ids)
        if self.simulate_batch_error:
            raise RuntimeError("Upstream Laravel batch verify connection failure")
        verified = []
        rejected = []
        for d in doc_ids:
            if d in self.products_map:
                verified.append(self.products_map[d])
            else:
                rejected.append(d)
        return verified, rejected, 0

    def refresh(self, doc_id):
        self.refresh_calls.append(doc_id)
        if self.simulate_refresh_error:
            raise RuntimeError("Upstream 500 error")
        return self.products_map.get(doc_id)

    def search_live_products(self, query=None, limit=20, min_discount=0, sort="featured"):
        self.search_live_calls.append({"query": query, "limit": limit, "min_discount": min_discount, "sort": sort})
        if query and query in self.fallback_map:
            return self.fallback_map[query]
        if min_discount > 0 and "discount" in self.fallback_map:
            return self.fallback_map["discount"]
        return []


class AiChatbotRAGScenariosTest(unittest.TestCase):
    """
    15 Required Test Scenarios for StillGood AI Assistant RAG pipeline.
    """

    # Scenario 1: General conversation (Intent Routing skips Search/LLM)
    def test_scenario_1_general_conversation(self):
        catalog = MockCatalog()
        search = MockSearch()
        ai = MockAI()
        service = ChatService(catalog, search, ai)

        for q in ["Bạn là ai?", "Xin chào", "StillGood là gì?", "Bạn giúp được gì?", "Cảm ơn bạn"]:
            res = service.ask(ChatRequest(question=q))
            self.assertEqual(res.products, [])
            self.assertTrue(len(res.answer) > 20)
            self.assertNotIn("Chưa tìm thấy", res.answer)

        # Verify no embeddings or search retrieval were called for general conversation
        self.assertEqual(len(search.retrieve_calls), 0)
        self.assertEqual(len(ai.embed_calls), 0)

    # Scenario 2: Specific food items search (bánh mì, sữa, trứng)
    def test_scenario_2_specific_food_items(self):
        p1 = make_test_product("product-10", "Bánh mì hoa cúc", price=35000)
        catalog = MockCatalog(products_map={"product-10": p1})
        search = MockSearch(hits=[{"id": "product-10", "name": "Bánh mì hoa cúc"}])
        ai = MockAI(selected_ids=["product-10"], intent="recommendation")
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Có bánh mì hoa cúc không?"))
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-10")
        self.assertEqual(res.products[0].price, 35000)
        self.assertIn("bánh mì", res.answer.lower())
        self.assertNotIn("API Laravel", res.answer)
        self.assertNotIn("product-10", res.answer)

    # Scenario 3: Budget filter in natural language ("dưới 30.000 đồng")
    def test_scenario_3_budget_filter_natural_language(self):
        p_cheap = make_test_product("product-1", "Bánh mì trứng", price=25000)
        p_expensive = make_test_product("product-2", "Thùng sữa tươi 1L", price=65000)

        catalog = MockCatalog(products_map={"product-1": p_cheap, "product-2": p_expensive})
        search = MockSearch(hits=[{"id": "product-1"}, {"id": "product-2"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai)

        # "dưới 30.000 đồng" parses max_price=30000
        res = service.ask(ChatRequest(question="Có sản phẩm nào cho bữa sáng dưới 30.000 đồng không?"))
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-1")
        # Ensure expensive product was filtered out BEFORE LLM
        sent_to_llm = ai.select_calls[0]["products"]
        self.assertEqual([p.id for p in sent_to_llm], ["product-1"])

    # Scenario 4: Discount filter ("đang giảm giá")
    def test_scenario_4_discount_filter(self):
        p_disc = make_test_product("product-1", "Rong biển ăn liền", price=50000, discount_percent=30.0)
        p_full = make_test_product("product-2", "Gạo lứt thơm", price=45000, discount_percent=0.0)

        catalog = MockCatalog(products_map={"product-1": p_disc, "product-2": p_full})
        search = MockSearch(hits=[{"id": "product-1"}, {"id": "product-2"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Có món nào đang giảm giá không?"))
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-1")
        self.assertEqual(res.products[0].lots[0].discount_percent, 30.0)
        self.assertIn("ưu đãi giảm giá", res.answer.lower())
        self.assertNotIn("API Laravel", res.answer)
        self.assertNotIn("product-1", res.answer)

    # Scenario 5: Nearby query with user GPS
    def test_scenario_5_nearby_with_gps(self):
        # User is at (10.7769, 106.7009)
        p_near = make_test_product("product-1", "Bánh mì gần", lat=10.7770, lon=106.7010)
        p_far = make_test_product("product-2", "Bánh mì xa", lat=16.0544, lon=108.2022) # Da Nang

        catalog = MockCatalog(products_map={"product-1": p_near, "product-2": p_far})
        search = MockSearch(hits=[{"id": "product-2"}, {"id": "product-1"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai)

        req = ChatRequest(
            question="Có bánh mì gì gần tôi không?",
            user_location=UserLocation(latitude=10.7769, longitude=106.7009)
        )
        res = service.ask(req)
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-1")
        self.assertIsNotNone(res.products[0].store.distance_km)
        self.assertIn("gần bạn", res.answer.lower())
        self.assertNotIn("API Laravel", res.answer)
        self.assertNotIn("product-1", res.answer)

    # Scenario 6: Nearby query without user GPS
    def test_scenario_6_nearby_without_gps(self):
        catalog = MockCatalog(products_map={})
        search = MockSearch(hits=[])
        ai = MockAI()
        service = ChatService(catalog, search, ai)

        # Question asks for near me, but no location provided and 0 matches
        req = ChatRequest(question="Có cửa hàng nào gần tôi không?")
        res = service.ask(req)
        self.assertEqual(res.answer, NO_LOCATION_PROMPT)

    # Scenario 7: Upstream API failure distinction (5xx vs genuine no-match)
    def test_scenario_7_api_failure_distinction(self):
        catalog = MockCatalog(products_map={}, simulate_batch_error=True, simulate_refresh_error=True)
        search = MockSearch(hits=[{"id": "product-1"}])
        ai = MockAI()
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Có bánh mì không?"))
        self.assertEqual(res.answer, SYSTEM_ERROR_MSG)
        self.assertEqual(res.products, [])

    # Scenario 8: Fallback to Laravel search when Azure Search has 0 hits
    def test_scenario_8_laravel_fallback_on_empty_search(self):
        p_fallback = make_test_product("product-99", "Bánh mì que giòn", price=15000)
        catalog = MockCatalog(
            products_map={},
            fallback_map={"bánh mì": [p_fallback]}
        )
        search = MockSearch(hits=[]) # Search engine returns 0 hits
        ai = MockAI(selected_ids=["product-99"])
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Tìm bánh mì"))
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-99")
        self.assertTrue(service.last_diagnostics.fallback_used)

    # Scenario 9: Store ID filtering
    def test_scenario_9_store_filtering(self):
        p1 = make_test_product("product-1", "Sản phẩm shop 1", store_id="1")
        p2 = make_test_product("product-2", "Sản phẩm shop 2", store_id="2")
        catalog = MockCatalog(products_map={"product-1": p1, "product-2": p2})
        search = MockSearch(hits=[{"id": "product-1"}, {"id": "product-2"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Món ăn", store_id=1))
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-1")

    # Scenario 10: Stock intent in answer formatting
    def test_scenario_10_stock_intent_formatting(self):
        p = make_test_product("product-1", "Nước khoáng", price=10000)
        p.lots[0].stock = 42
        catalog = MockCatalog(products_map={"product-1": p})
        search = MockSearch(hits=[{"id": "product-1"}])
        ai = MockAI(selected_ids=["product-1"], intent="stock")
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Còn bao nhiêu chai nước khoáng?"))
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].lots[0].stock, 42)
        self.assertIn("42 đơn vị", res.answer)
        self.assertNotIn("API Laravel", res.answer)
        self.assertNotIn("product-1", res.answer)
        self.assertNotIn("lô 101", res.answer)

    # Scenario 11: Expiry intent in answer formatting
    def test_scenario_11_expiry_intent_formatting(self):
        p = make_test_product("product-1", "Sữa tươi hạn gần", price=15000)
        catalog = MockCatalog(products_map={"product-1": p})
        search = MockSearch(hits=[{"id": "product-1"}])
        ai = MockAI(selected_ids=["product-1"], intent="expiry")
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Sữa tươi khi nào hết hạn?"))
        self.assertEqual(len(res.products), 1)
        self.assertIn("hạn dùng", res.answer.lower())
        self.assertNotIn("API Laravel", res.answer)
        self.assertNotIn("product-1", res.answer)
        self.assertNotIn("lô 101", res.answer)

    # Scenario 12: Batch verification efficiency and rejected product handling
    def test_scenario_12_batch_verification(self):
        p1 = make_test_product("product-1", "Món còn hàng")
        # Product 2 does not exist in catalog
        catalog = MockCatalog(products_map={"product-1": p1})
        search = MockSearch(hits=[{"id": "product-1"}, {"id": "product-2"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai)

        res = service.ask(ChatRequest(question="Tìm món ngon"))
        self.assertEqual(len(catalog.batch_verify_calls), 1)
        self.assertEqual(catalog.batch_verify_calls[0], ["product-1", "product-2"])
        self.assertEqual(len(res.products), 1)
        self.assertEqual(res.products[0].id, "product-1")

    # Scenario 13: Strict rejection of model hallucinated IDs
    def test_scenario_13_rejection_of_hallucinated_ids(self):
        p1 = make_test_product("product-1", "Món thật")
        catalog = MockCatalog(products_map={"product-1": p1})
        search = MockSearch(hits=[{"id": "product-1"}])
        ai = MockAI(selected_ids=["product-hallucinated-999"])
        service = ChatService(catalog, search, ai)

        with self.assertRaises(ValueError) as ctx:
            service.ask(ChatRequest(question="Tìm món"))
        self.assertIn("unverified product ID", str(ctx.exception))

    # Scenario 14: Token budget compliance and diagnostic metrics
    def test_scenario_14_diagnostics_metrics(self):
        p1 = make_test_product("product-1", "Bánh ngọt", price=20000)
        catalog = MockCatalog(products_map={"product-1": p1})
        search = MockSearch(hits=[{"id": "product-1"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai)

        service.ask(ChatRequest(question="Bánh ngọt"))
        diag = service.last_diagnostics
        self.assertIsNotNone(diag)
        self.assertEqual(diag.valid_product_ids_count, 1)
        self.assertEqual(diag.verified_products_count, 1)
        self.assertEqual(diag.selected_by_llm_count, 1)
        self.assertIn("embed", diag.timings)
        self.assertIn("search", diag.timings)
        self.assertIn("verify", diag.timings)
        self.assertIn("llm", diag.timings)

    # Scenario 15: ChatResponse schema contract verification
    def test_scenario_15_chat_response_contract(self):
        p1 = make_test_product("product-1", "Bánh su kem", price=18000)
        catalog = MockCatalog(products_map={"product-1": p1})
        search = MockSearch(hits=[{"id": "product-1"}])
        ai = MockAI(selected_ids=["product-1"])
        service = ChatService(catalog, search, ai, storefront_url="https://store.example.test")

        res = service.ask(ChatRequest(question="Bánh su kem"))
        self.assertIsInstance(res, ChatResponse)
        self.assertIsInstance(res.answer, str)
        self.assertIsInstance(res.products, list)
        self.assertEqual(res.products[0].url, "https://store.example.test/san-pham/1")
        self.assertEqual(res.products[0].price, 18000.0)
        self.assertEqual(res.products[0].store.name, "Cửa Hàng Tiện Lợi")
