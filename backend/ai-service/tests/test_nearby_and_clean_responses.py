import logging
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.schemas.chat import ChatRequest, ChatResponse, UserLocation
from app.services.catalog_service import LiveLot, LiveProduct
from app.services.chat_service import (
    ChatService,
    NO_LOCATION_PROMPT,
    NO_MATCH,
    SYSTEM_ERROR_MSG,
)
from app.services.query_parser import (
    extract_constraints,
    is_product_relevant,
)


def create_fixture_dataset():
    """
    Creates a dataset of 7 stores and 105 products covering:
    - Bánh mì at various distances (3km, 5.5km, 10.5km, 600km)
    - Non-bread bakery ("Bánh AFC Lúa mì", "Bánh quy bơ", "Bánh gạo nướng") close to user (0.0km)
    - Sữa products (milk, yogurt)
    - Budget items (<30k, >=30k)
    - Discounted items
    - Products with missing store coordinates
    """
    now = datetime.now(timezone.utc)

    # 7 stores
    stores = {
        "store-1": {"id": 1, "name": "GreenMart Q1", "lat": 10.7769, "lon": 106.7009},     # 0.0 km
        "store-2": {"id": 2, "name": "Tiệm Bánh Bình Thạnh", "lat": 10.8010, "lon": 106.7110}, # ~3.0 km
        "store-3": {"id": 3, "name": "FreshMart Q7", "lat": 10.7325, "lon": 106.7180},    # ~5.5 km
        "store-4": {"id": 4, "name": "Bakery Thủ Đức", "lat": 10.8500, "lon": 106.7600},   # ~10.5 km
        "store-5": {"id": 5, "name": "Đà Nẵng Mart", "lat": 16.0544, "lon": 108.2022},    # ~600 km
        "store-6": {"id": 6, "name": "Hà Nội Mart", "lat": 21.0285, "lon": 105.8542},     # ~1140 km
        "store-7": {"id": 7, "name": "Kho Không Tọa Độ", "lat": None, "lon": None},        # No coordinates
    }

    products = {}

    def add_p(pid, name, s_key, price, discount=0.0, stock=20, days=5):
        st = stores[s_key]
        lot = LiveLot(
            id=int(pid.replace("product-", "")) * 10,
            price=price,
            stock=stock,
            expiry=now + timedelta(days=days),
            discount_percent=discount,
        )
        products[pid] = LiveProduct(
            id=pid,
            name=name,
            store_id=str(st["id"]),
            content=f"Tên sản phẩm: {name}\nCửa hàng: {st['name']}",
            price=price,
            lots=[lot],
            checked_at=now,
            store_name=st["name"],
            store_latitude=st["lat"],
            store_longitude=st["lon"],
        )

    # Store 1 (0km away): Crackers / Cookies that contain "bánh" or "lúa mì" but are NOT "bánh mì"
    add_p("product-1", "Bánh AFC Dinh Dưỡng Lúa Mì", "store-1", 28000, discount=15.0)
    add_p("product-2", "Bánh Quy Bơ Pháp LU", "store-1", 45000, discount=0.0)
    add_p("product-3", "Bánh Gạo Nướng An Vị Tảo Biển", "store-1", 22000, discount=10.0)
    add_p("product-4", "Bánh Tráng Rìa Tôm Cay", "store-1", 15000, discount=0.0)
    add_p("product-5", "Bánh Quế Socola Orion", "store-1", 18000, discount=0.0)

    # Store 2 (~3.0 km): Genuine Bánh Mì products!
    add_p("product-10", "Bánh mì que Hải Phòng", "store-2", 15000, discount=0.0)
    add_p("product-11", "Bánh mì kẹp thịt xá xíu", "store-2", 25000, discount=20.0)
    add_p("product-12", "🥖 BÁNH MÌ MỀM DẺO BƠ TỎI", "store-2", 20000, discount=0.0)
    add_p("product-13", "Bánh mì chuối nướng", "store-2", 18000, discount=10.0)

    # Store 3 (~5.5 km): More Bánh Mì & Sữa
    add_p("product-20", "Bánh mì hoa cúc Pháp", "store-3", 35000, discount=0.0)
    add_p("product-21", "Sữa tươi tiệt trùng Vinamilk 1L", "store-3", 32000, discount=0.0)
    add_p("product-22", "Sữa chua uống Probi 5 chai", "store-3", 24000, discount=15.0)
    add_p("product-23", "Bánh mì gối lúa mạch", "store-3", 26000, discount=0.0)

    # Store 4 (~10.5 km): Bánh mì & canned items
    add_p("product-30", "Bánh mì Baguette nguyên cám", "store-3", 22000, discount=0.0)
    add_p("product-31", "Sữa đặc có đường Ông Thọ", "store-4", 25000, discount=0.0)
    add_p("product-32", "Đồ đóng hộp Thịt Heo Hầm Vissan", "store-4", 38000, discount=25.0)

    # Store 5 (Da Nang, ~600 km):
    add_p("product-40", "Bánh mì chả bò Đà Nẵng", "store-5", 25000, discount=0.0)
    add_p("product-41", "Bánh mì que Đà Nẵng", "store-5", 12000, discount=0.0)

    # Store 7 (Missing coords):
    add_p("product-50", "Bánh mì sấy bơ đường", "store-7", 19000, discount=0.0)

    # Generate additional products up to 105 total products
    for i in range(51, 106):
        s_choice = f"store-{(i % 6) + 1}"
        cat_type = i % 5
        if cat_type == 0:
            add_p(f"product-{i}", f"Sữa dinh dưỡng hộp {i}", s_choice, 15000 + (i % 20) * 1000, discount=float(i % 30))
        elif cat_type == 1:
            add_p(f"product-{i}", f"Bánh ngọt muffin vị việt quất {i}", s_choice, 20000 + (i % 15) * 1000, discount=0.0)
        elif cat_type == 2:
            add_p(f"product-{i}", f"Đồ đóng hộp cá ngừ ngâm dầu {i}", s_choice, 30000 + (i % 10) * 1000, discount=10.0)
        elif cat_type == 3:
            add_p(f"product-{i}", f"Rau củ hữu cơ tươi ngon {i}", s_choice, 12000 + (i % 8) * 1000, discount=0.0)
        else:
            add_p(f"product-{i}", f"Bánh mì mè đen ngũ cốc {i}", s_choice, 25000 + (i % 10) * 1000, discount=float(i % 25))

    return products, stores


class MockDatasetCatalog:
    def __init__(self, products_map):
        self.products_map = products_map
        self.search_calls = []
        self.batch_verify_calls = []

    def batch_verify(self, doc_ids):
        self.batch_verify_calls.append(doc_ids)
        verified = [self.products_map[d] for d in doc_ids if d in self.products_map]
        rejected = [d for d in doc_ids if d not in self.products_map]
        return verified, rejected, 0

    def refresh(self, doc_id):
        return self.products_map.get(doc_id)

    def search_live_products(self, query=None, limit=20, min_discount=0, sort="featured", lat=None, lng=None):
        self.search_calls.append({"query": query, "limit": limit, "min_discount": min_discount, "sort": sort, "lat": lat, "lng": lng})
        results = list(self.products_map.values())

        if query and query not in ("thực phẩm", "giảm giá ưu đãi"):
            results = [p for p in results if is_product_relevant(p.name, p.content, query)]

        if min_discount > 0:
            results = [p for p in results if p.lots[0].discount_percent >= min_discount]

        if sort in ("nearby", "distance") and lat is not None and lng is not None:
            # Sort by simulated proximity
            from app.services.catalog_service import haversine_km
            def dist_fn(p):
                if p.store_latitude is None or p.store_longitude is None:
                    return 999999
                return haversine_km(lat, lng, p.store_latitude, p.store_longitude)
            results.sort(key=dist_fn)
        elif sort == "discount":
            results.sort(key=lambda p: p.lots[0].discount_percent, reverse=True)

        return results[:limit]


class MockAISelector:
    def __init__(self, return_empty=False, intent="recommendation"):
        self.return_empty = return_empty
        self.intent = intent
        self.select_calls = []

    def embed(self, texts, **kwargs):
        return [[0.01] * 1536 for _ in texts]

    def select(self, question, products):
        self.select_calls.append({"question": question, "products": products})
        if self.return_empty:
            return SimpleNamespace(product_ids=[], intent=self.intent)
        # Select top relevant
        ids = [p.id for p in products[:5]]
        return SimpleNamespace(product_ids=ids, intent=self.intent)


class MockVectorSearch:
    def __init__(self, hits):
        self.hits = hits

    def retrieve(self, question, vector, top, **kwargs):
        return self.hits[:top]


class TestNearbyAndCleanResponses(unittest.TestCase):
    """
    16 Comprehensive Test Scenarios for Task 5:
    Nearby product search, location intent separation, strict relevance,
    deterministic fallback, clean responses with zero technical leaks.
    """

    @classmethod
    def setUpClass(cls):
        cls.products_map, cls.stores = create_fixture_dataset()
        cls.user_loc = UserLocation(latitude=10.7769, longitude=106.7009) # District 1, HCMC

    # Scenario 1: "Tìm bánh mì gần tôi" with GPS enabled
    def test_01_nearby_banh_mi_with_gps(self):
        catalog = MockDatasetCatalog(self.products_map)
        # Hits contain both crackers and bread
        search_hits = [{"id": f"product-{i}"} for i in range(1, 15)]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)

        # Strictly reject cookies / crackers ("Bánh AFC", "Bánh quy")
        for p in res.products:
            self.assertTrue(is_product_relevant(p.name, "", "bánh mì"), f"Irrelevant product returned: {p.name}")
            self.assertNotIn("AFC", p.name)
            self.assertNotIn("Bánh Quy", p.name)

        # First product should be the closest bakery (Store 2, ~3.0 km)
        self.assertEqual(res.products[0].store.id, 2)
        self.assertAlmostEqual(res.products[0].store.distance_km, 3.0, delta=0.5)

    # Scenario 2: "Tìm bánh mì bán gần tôi nhất"
    def test_02_nearest_banh_mi_request(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": f"product-{i}"} for i in range(1, 15)]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì bán gần tôi nhất", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)
        self.assertEqual(res.products[0].store.id, 2) # Nearest store with bánh mì
        self.assertIn("gần bạn nhất", res.answer)

    # Scenario 3: "Tìm sữa gần tôi"
    def test_03_nearby_milk_request(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-21"}, {"id": "product-22"}, {"id": "product-1"}]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm sữa gần tôi", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)
        for p in res.products:
            self.assertTrue(is_product_relevant(p.name, "", "sữa"))
            self.assertNotIn("AFC", p.name)

    # Scenario 4: "Tìm sản phẩm dưới 30.000đ gần tôi"
    def test_04_budget_filter_nearby(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-10"}, {"id": "product-20"}] # 10 is 15k, 20 is 35k
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm sản phẩm dưới 30.000đ gần tôi", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)
        for p in res.products:
            self.assertLessEqual(p.price, 30000.0)

    # Scenario 5: "Tìm sản phẩm giảm giá gần tôi"
    def test_05_discount_filter_nearby(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-11"}, {"id": "product-10"}] # 11 has 20% discount, 10 has 0%
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm sản phẩm giảm giá gần tôi", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)
        for p in res.products:
            self.assertGreater(p.lots[0].discount_percent, 0)

    # Scenario 6: No GPS still searches system-wide
    def test_06_banh_mi_without_gps(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-10"}, {"id": "product-11"}]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Có bánh mì nào không?"))
        self.assertGreater(len(res.products), 0)
        # Without user GPS, distance_km should be None
        self.assertIsNone(res.products[0].store.distance_km)

    # Scenario 7: Store lacking coordinates is NOT treated as 0 km
    def test_07_missing_store_coords_not_zero_km(self):
        two_prods = {
            "product-50": self.products_map["product-50"],
            "product-10": self.products_map["product-10"],
        }
        catalog = MockDatasetCatalog(two_prods)
        search_hits = [{"id": "product-50"}, {"id": "product-10"}]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì", user_location=self.user_loc))
        self.assertEqual(len(res.products), 2)

        # Store with coordinates (Store 2, 3km) MUST be sorted before store with no coordinates
        self.assertEqual(res.products[0].id, "product-10")
        self.assertIsNotNone(res.products[0].store.distance_km)

        # Product with no coordinates must have distance_km = None, NEVER 0.0
        self.assertEqual(res.products[1].id, "product-50")
        self.assertIsNone(res.products[1].store.distance_km)

    # Scenario 8: Nearest product is outside top 25 vector hits
    def test_08_nearest_product_outside_top_25_vector_hits(self):
        catalog = MockDatasetCatalog(self.products_map)
        # Vector search only returns 25 far-away products from Da Nang / Hanoi
        far_hits = [{"id": f"product-{i}"} for i in range(55, 80)]
        service = ChatService(catalog, MockVectorSearch(far_hits), MockAISelector())

        # Proximity retrieval queries Laravel directly for "bánh mì" with lat/lng
        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)
        # The closest product (Store 2, 3km) should still be retrieved and ranked #1
        self.assertEqual(res.products[0].store.id, 2)
        self.assertAlmostEqual(res.products[0].store.distance_km, 3.0, delta=0.5)

    # Scenario 9: Azure AI Search returns 0 hits, but Laravel finds items
    def test_09_laravel_finds_when_azure_search_empty(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [] # Azure Search is empty
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi", user_location=self.user_loc))
        self.assertGreater(len(res.products), 0)
        self.assertTrue(service.last_diagnostics.fallback_used)
        self.assertIn("bánh mì", res.products[0].name.lower())

    # Scenario 10: Deterministic fallback when LLM selects empty list
    def test_10_deterministic_fallback_on_empty_llm_selection(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-10"}, {"id": "product-11"}, {"id": "product-12"}]
        # Mock AI that returns empty selection
        selector = MockAISelector(return_empty=True)
        service = ChatService(catalog, MockVectorSearch(search_hits), selector)

        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi", user_location=self.user_loc))
        # Must NOT return empty products due to deterministic fallback!
        self.assertGreater(len(res.products), 0)
        self.assertEqual(res.products[0].id, "product-10")

    # Scenario 11: Honestly reports when specific item genuinely does not exist
    def test_11_honest_reporting_when_product_not_found(self):
        # Catalog has products, but none related to "pizza"
        catalog = MockDatasetCatalog(self.products_map)
        service = ChatService(catalog, MockVectorSearch([]), MockAISelector())

        res = service.ask(ChatRequest(question="Có pizza hải sản gần tôi không?", user_location=self.user_loc))
        # Should not invent pizza
        for p in res.products:
            self.assertNotIn("pizza", p.name.lower())
        self.assertIn("chưa tìm thấy", res.answer.lower())

    # Scenario 12: No products within 5km radius
    def test_12_radius_filter_no_products(self):
        # Create a catalog where only Da Nang store (600km) has items
        only_far_products = {
            "product-40": self.products_map["product-40"]
        }
        catalog = MockDatasetCatalog(only_far_products)
        service = ChatService(catalog, MockVectorSearch([{"id": "product-40"}]), MockAISelector())

        res = service.ask(ChatRequest(
            question="Tìm bánh mì gần tôi",
            user_location=self.user_loc,
            radius_km=5.0
        ))
        self.assertEqual(len(res.products), 0)
        self.assertIn("5.0 km", res.answer)

    # Scenario 13: Coordinates are NOT logged to logger
    def test_13_coordinates_not_logged(self):
        import io
        catalog = MockDatasetCatalog(self.products_map)
        service = ChatService(catalog, MockVectorSearch([{"id": "product-10"}]), MockAISelector())

        log_stream = io.StringIO()
        handler = logging.StreamHandler(log_stream)
        logger = logging.getLogger()
        logger.addHandler(handler)
        try:
            service.ask(ChatRequest(
                question="Tìm bánh mì",
                user_location=UserLocation(latitude=10.77691234, longitude=106.70098765)
            ))
            logged = log_stream.getvalue()
            self.assertNotIn("10.77691234", logged)
            self.assertNotIn("106.70098765", logged)
        finally:
            logger.removeHandler(handler)

    # Scenario 14: Prose response contains ZERO technical leaks
    def test_14_no_technical_leaks_in_answer(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-10"}, {"id": "product-11"}]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi nhất", user_location=self.user_loc))

        forbidden_terms = [
            "API Laravel", "Laravel", "Azure AI Search", "Azure OpenAI",
            "RAG", "embedding", "product-10", "product-11", "ID: product",
            "http://", "https://"
        ]
        for term in forbidden_terms:
            self.assertNotIn(term, res.answer, f"Technical leak found in answer: '{term}'")

    # Scenario 15: No duplicated bulleted list between answer prose and product cards
    def test_15_no_duplicate_info_between_answer_and_cards(self):
        catalog = MockDatasetCatalog(self.products_map)
        search_hits = [{"id": "product-10"}, {"id": "product-11"}]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi", user_location=self.user_loc))

        # Answer should be a clean, natural introductory message
        self.assertNotIn("- Bánh mì que Hải Phòng", res.answer)
        self.assertNotIn("15.000 đồng tại Tiệm Bánh Bình Thạnh", res.answer)
        # Cards retain the details
        self.assertEqual(res.products[0].name, "Bánh mì que Hải Phòng")
        self.assertEqual(res.products[0].price, 15000.0)
        self.assertIsNotNone(res.products[0].store)

    # Scenario 16: No N+1 API requests during search and verification
    def test_16_no_n_plus_one_api_requests(self):
        catalog = MockDatasetCatalog(self.products_map)
        # 30 search hits
        search_hits = [{"id": f"product-{i}"} for i in range(1, 31)]
        service = ChatService(catalog, MockVectorSearch(search_hits), MockAISelector())

        res = service.ask(ChatRequest(question="Tìm bánh mì gần tôi", user_location=self.user_loc))
        # Batch verification should be called exactly once
        self.assertEqual(len(catalog.batch_verify_calls), 1)
        # Search live should be called at most once or twice, never in a loop per product
        self.assertLessEqual(len(catalog.search_calls), 2)


if __name__ == "__main__":
    unittest.main()
