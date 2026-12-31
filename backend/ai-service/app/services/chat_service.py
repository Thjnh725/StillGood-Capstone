import logging
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone

from app.schemas.chat import ChatResponse, ProductSource, StoreSummary
from app.services.storage_guidance import storage_answer
from app.services.catalog_service import haversine_km
from app.services.query_parser import (
    classify_intent,
    get_general_conversation_response,
    extract_constraints,
    is_product_relevant,
)

logger = logging.getLogger(__name__)

NO_MATCH = "Chưa tìm thấy sản phẩm phù hợp đang bán trong dữ liệu được cung cấp. Bạn thử mô tả cụ thể hơn nhé."
NO_LOCATION_PROMPT = "Để tìm sản phẩm hoặc cửa hàng gần bạn nhất, bạn vui lòng bật định vị hoặc chia sẻ vị trí của mình nhé."
SYSTEM_ERROR_MSG = "Hệ thống đang đồng bộ dữ liệu sản phẩm, vui lòng thử lại sau giây lát."
VIETNAM = timezone(timedelta(hours=7))


def money(value: float) -> str:
    return f"{value:,.0f}".replace(",", ".") + " đồng"


def is_location_intent(question: str) -> bool:
    q = question.lower()
    keywords = ["gần tôi", "gần đây", "gần nhất", "bán kính", "xung quanh", "ở đâu", "địa chỉ", "shop nào gần", "cửa hàng nào gần"]
    return any(k in q for k in keywords)


@dataclass
class DiagnosticMetrics:
    question: str
    intent: str
    index_name: str
    search_hits_count: int = 0
    valid_product_ids_count: int = 0
    verified_products_count: int = 0
    rejected_api_error_count: int = 0
    rejected_expired_or_oos_count: int = 0
    rejected_filter_count: int = 0
    sent_to_llm_count: int = 0
    selected_by_llm_count: int = 0
    fallback_used: bool = False
    timings: dict[str, float] = field(default_factory=dict)


class ChatService:
    def __init__(self, catalog, search, ai, top=8, storefront_url="https://store.example.test"):
        self.catalog = catalog
        self.search = search
        self.ai = ai
        self.top = top
        self.storefront_url = storefront_url.rstrip("/")
        self.last_diagnostics: DiagnosticMetrics | None = None

    def _safe_search_catalog(self, query=None, limit=30, min_discount=0, sort="featured", lat=None, lng=None):
        if not hasattr(self.catalog, "search_live_products"):
            return []
        try:
            return self.catalog.search_live_products(
                query=query,
                limit=limit,
                min_discount=min_discount,
                sort=sort,
                lat=lat,
                lng=lng,
            )
        except TypeError:
            return self.catalog.search_live_products(
                query=query,
                limit=limit,
                min_discount=min_discount,
                sort=sort,
            )
        except Exception as exc:
            logger.warning("[CATALOG] search_live_products failed: %s", type(exc).__name__)
            return []

    def ask(self, request):
        guidance = storage_answer(request.question)
        if guidance is not None:
            self.last_diagnostics = None
            return ChatResponse(answer=guidance, products=[])
        t_start = time.time()
        timings = {}

        # Stage 0: Intent Routing
        intent_type, subtype = classify_intent(request.question)
        if intent_type == "GENERAL_CONVERSATION":
            self.last_diagnostics = DiagnosticMetrics(
                question=request.question,
                intent=f"GENERAL_{subtype}",
                index_name=getattr(self.search, "settings", None) and getattr(self.search.settings, "search_index", "stillgood-products") or "stillgood-products",
                timings={"total": time.time() - t_start}
            )
            return ChatResponse(
                answer=get_general_conversation_response(subtype),
                products=[]
            )

        # Extract text constraints (price, discount, keyword expansion, location intent)
        constraints = extract_constraints(
            request.question,
            req_max_price=request.max_price,
            req_discounted=request.discounted_only
        )
        effective_max_price = constraints.max_price
        effective_discounted_only = constraints.discounted_only
        clean_search_query = constraints.clean_search_text
        primary_kw = constraints.primary_keyword

        has_user_loc = request.user_location is not None
        user_lat = request.user_location.latitude if has_user_loc else None
        user_lng = request.user_location.longitude if has_user_loc else None
        retrieve_top = max(self.top, 25)

        # Stage 1: Embedding
        t_embed_start = time.time()
        try:
            vector = self.ai.embed([clean_search_query or request.question])[0]
        except Exception as exc:
            logger.error("[STAGE: embedding] Failed to embed question: %s", type(exc).__name__)
            raise
        timings["embed"] = time.time() - t_embed_start

        # Stage 2: Search Retrieval (Azure AI Search)
        t_search_start = time.time()
        hits = []
        try:
            kwargs = {}
            if has_user_loc:
                kwargs["user_location"] = request.user_location
            if request.radius_km is not None:
                kwargs["radius_km"] = request.radius_km

            hits = self.search.retrieve(
                clean_search_query or request.question,
                vector,
                retrieve_top,
                **kwargs
            )
        except TypeError:
            try:
                hits = self.search.retrieve(clean_search_query or request.question, vector, retrieve_top)
            except Exception as exc:
                logger.error("[STAGE: azure_search] Retrieval failure: %s", type(exc).__name__)
                hits = []
        except Exception as exc:
            logger.error("[STAGE: azure_search] Retrieval failure: %s", type(exc).__name__)
            hits = []
        timings["search"] = time.time() - t_search_start

        # Stage 3: Upstream verification and proximity/direct catalog search
        t_verify_start = time.time()
        now = datetime.now(timezone.utc)
        hits_count = len(hits)
        valid_doc_ids = []
        seen = set()
        for hit in hits:
            key = hit.get("id")
            if isinstance(key, str) and key.startswith("product-") and key not in seen:
                seen.add(key)
                valid_doc_ids.append(key)

        api_errors = 0
        verified_map = {}

        # 3A. Batch verify Azure Search candidates
        if valid_doc_ids:
            if hasattr(self.catalog, "batch_verify"):
                try:
                    batch_verified, rejected_ids, api_errors = self.catalog.batch_verify(valid_doc_ids)
                    for p in batch_verified:
                        verified_map[p.id] = p
                except Exception as exc:
                    api_errors += len(valid_doc_ids)
                    logger.warning("[STAGE: laravel_product] batch_verify exception: %s", type(exc).__name__)
            else:
                for key in valid_doc_ids:
                    try:
                        live = self.catalog.refresh(key)
                        if live:
                            verified_map[key] = live
                    except Exception as exc:
                        api_errors += 1
                        logger.warning("[STAGE: laravel_product] Failed to verify product %s: %s", key, type(exc).__name__)

        # 3B. Direct Laravel full-database proximity retrieval
        # If user specified a primary keyword (e.g. "bánh mì", "sữa") or asked for nearby items,
        # query Laravel across the entire database sorted by proximity or keyword relevance.
        fallback_used = False
        if hasattr(self.catalog, "search_live_products"):
            if primary_kw:
                kw_prods = self._safe_search_catalog(
                    query=primary_kw,
                    limit=30,
                    lat=user_lat,
                    lng=user_lng,
                    sort="nearby" if has_user_loc else "featured"
                )
                for p in kw_prods:
                    if p.id not in verified_map:
                        verified_map[p.id] = p
                        fallback_used = True

            if has_user_loc and (not primary_kw or len(verified_map) < 5):
                loc_prods = self._safe_search_catalog(
                    query=clean_search_query or None,
                    limit=30,
                    lat=user_lat,
                    lng=user_lng,
                    sort="nearby"
                )
                for p in loc_prods:
                    if p.id not in verified_map:
                        verified_map[p.id] = p
                        fallback_used = True

            if effective_discounted_only and len(verified_map) < 5:
                disc_prods = self._safe_search_catalog(
                    query=None,
                    limit=30,
                    min_discount=1,
                    lat=user_lat,
                    lng=user_lng,
                    sort="discount"
                )
                for p in disc_prods:
                    if p.id not in verified_map:
                        verified_map[p.id] = p
                        fallback_used = True

        timings["verify"] = time.time() - t_verify_start

        # Store distance cache to compute Haversine distance once per store
        store_distance_cache: dict[str, float | None] = {}

        def get_store_distance(store_id: str | None, lat: float | None, lon: float | None) -> float | None:
            if not has_user_loc or lat is None or lon is None:
                return None
            cache_key = f"{store_id}_{lat}_{lon}"
            if cache_key not in store_distance_cache:
                d = haversine_km(user_lat, user_lng, lat, lon)
                store_distance_cache[cache_key] = round(d, 1)
            return store_distance_cache[cache_key]

        # Filter candidate lots and partition by strict relevance
        strictly_relevant = []
        alternatives = []
        rejected_filter = 0
        rejected_expired = 0

        for live in verified_map.values():
            lots = [
                lot for lot in live.lots
                if lot.expiry > now
                and (effective_max_price is None or lot.price <= effective_max_price)
                and (not effective_discounted_only or lot.discount_percent > 0)
                and (request.expires_within_days is None or lot.expiry <= now + timedelta(days=request.expires_within_days))
            ]
            if not lots:
                has_future_lot = any(lot.expiry > now for lot in live.lots)
                if has_future_lot:
                    rejected_filter += 1
                else:
                    rejected_expired += 1
                continue

            if request.store_id is not None and live.store_id != str(request.store_id):
                rejected_filter += 1
                continue

            distance_km = get_store_distance(live.store_id, live.store_latitude, live.store_longitude)

            if has_user_loc and request.radius_km is not None:
                if distance_km is None or distance_km > request.radius_km:
                    rejected_filter += 1
                    continue

            cand = live.model_copy(update={"lots": lots, "price": lots[0].price})

            # Check strict product relevance
            if primary_kw:
                if is_product_relevant(cand.name, cand.content, primary_kw):
                    strictly_relevant.append((cand, distance_km))
                else:
                    alternatives.append((cand, distance_km))
            else:
                strictly_relevant.append((cand, distance_km))

        # Determine active candidate list
        is_alternative = False
        if strictly_relevant:
            candidates = strictly_relevant
        elif alternatives and (not primary_kw or has_user_loc):
            # Propose alternatives when no exact match exists
            candidates = alternatives
            is_alternative = True
        else:
            candidates = []

        # Additional fallback: Try fallback keywords if both lists are empty
        if not candidates and hasattr(self.catalog, "search_live_products"):
            for kw in constraints.fallback_keywords:
                try:
                    fb_prods = self._safe_search_catalog(kw, limit=20, lat=user_lat, lng=user_lng)
                    for live in fb_prods:
                        lots = [
                            lot for lot in live.lots
                            if lot.expiry > now
                            and (effective_max_price is None or lot.price <= effective_max_price)
                            and (not effective_discounted_only or lot.discount_percent > 0)
                            and (request.expires_within_days is None or lot.expiry <= now + timedelta(days=request.expires_within_days))
                        ]
                        if not lots:
                            continue
                        distance_km = get_store_distance(live.store_id, live.store_latitude, live.store_longitude)
                        if has_user_loc and request.radius_km is not None:
                            if distance_km is None or distance_km > request.radius_km:
                                continue
                        cand = live.model_copy(update={"lots": lots, "price": lots[0].price})
                        if primary_kw and not is_product_relevant(cand.name, cand.content, primary_kw):
                            alternatives.append((cand, distance_km))
                        else:
                            candidates.append((cand, distance_km))
                    if candidates or alternatives:
                        fallback_used = True
                        if not candidates and alternatives:
                            candidates = alternatives
                            is_alternative = True
                        break
                except Exception:
                    pass

        # Check for candidates emptiness
        if not candidates:
            if api_errors > 0 and len(valid_doc_ids) > 0 and api_errors == len(valid_doc_ids):
                return ChatResponse(answer=SYSTEM_ERROR_MSG, products=[])
            if has_user_loc and request.radius_km is not None:
                return ChatResponse(
                    answer=f"Không tìm thấy sản phẩm nào trong bán kính {request.radius_km} km từ vị trí của bạn. Bạn thử mở rộng bán kính tìm kiếm nhé.",
                    products=[]
                )
            if not has_user_loc and (constraints.has_location or is_location_intent(request.question)):
                return ChatResponse(answer=NO_LOCATION_PROMPT, products=[])
            if primary_kw:
                return ChatResponse(
                    answer=f"Chưa tìm thấy sản phẩm {primary_kw} phù hợp đang mở bán. Bạn thử tìm món khác hoặc quay lại sau nhé!",
                    products=[]
                )
            return ChatResponse(answer=NO_MATCH, products=[])

        # Rank candidates
        if has_user_loc:
            # Stores with valid coordinates come first, sorted by distance; missing coords sort last
            candidates.sort(key=lambda pair: (0 if pair[1] is not None else 1, pair[1] or 999999, pair[0].price))
        elif effective_discounted_only:
            candidates.sort(key=lambda pair: pair[0].lots[0].discount_percent, reverse=True)
        elif effective_max_price is not None:
            candidates.sort(key=lambda pair: pair[0].price)

        candidate_products = [pair[0] for pair in candidates]
        distance_map = {pair[0].id: pair[1] for pair in candidates}

        # Stage 4: LLM Selection
        t_llm_start = time.time()
        top_for_llm = candidate_products[:5]
        try:
            selection = self.ai.select(request.question, top_for_llm)
        except Exception as exc:
            logger.error("[STAGE: llm_selection] Model selection failure: %s", type(exc).__name__)
            raise
        timings["llm"] = time.time() - t_llm_start

        by_id = {product.id: product for product in candidate_products}

        # Task 3: Deterministic fallback if LLM returns empty product_ids
        if not selection.product_ids and candidate_products:
            # Deterministic ranking fallback with top verified candidates
            selected_ids = [p.id for p in top_for_llm]
            selection_intent = "recommendation"
        else:
            if any(key not in by_id for key in selection.product_ids):
                raise ValueError("Model selected an unverified product ID")
            selected_ids = [key for key in dict.fromkeys(selection.product_ids) if key in by_id]
            selection_intent = selection.intent

        selected = [by_id[key] for key in selected_ids]
        final_now = datetime.now(timezone.utc)
        still_available = []
        for product in selected:
            lots = [
                lot for lot in product.lots
                if lot.expiry > final_now
                and (lot.rescue_ends_at is None or lot.rescue_ends_at > final_now)
            ]
            if lots:
                still_available.append(product.model_copy(update={"lots": lots, "price": lots[0].price}))
        selected = still_available

        if not selected:
            if primary_kw:
                return ChatResponse(
                    answer=f"Chưa tìm thấy sản phẩm {primary_kw} phù hợp đang mở bán. Bạn thử tìm món khác hoặc quay lại sau nhé!",
                    products=[]
                )
            return ChatResponse(answer=NO_MATCH, products=[])

        # Stage 5: Response Serialization & Natural Formatting (No Technical Leaks)
        sources = []
        for p in selected:
            s_summary = None
            if p.store_id:
                try:
                    s_id = int(p.store_id)
                except ValueError:
                    s_id = 0
                s_summary = StoreSummary(
                    id=s_id,
                    name=p.store_name or f"Cửa hàng #{p.store_id}",
                    address=p.store_address,
                    latitude=p.store_latitude,
                    longitude=p.store_longitude,
                    distance_km=distance_map.get(p.id)
                )

            sources.append(ProductSource(
                id=p.id,
                name=p.name,
                url=f"{self.storefront_url}/san-pham/{p.id.removeprefix('product-')}",
                price=p.price,
                lots=p.lots,
                checked_at=p.checked_at,
                store=s_summary
            ))

        # Generate natural Vietnamese prose without technical jargon
        kw_display = f"{primary_kw} " if primary_kw else ""
        if is_alternative:
            answer = f"Hiện mình chưa tìm thấy {primary_kw or 'món bạn tìm'} đang bán ở các cửa hàng gần bạn. Bạn tham khảo một số món ăn khác đang bán gần bạn nhé:"
        elif has_user_loc:
            if constraints.is_nearest:
                answer = f"Mình tìm thấy một số sản phẩm {kw_display}đang bán gần bạn nhất, được sắp xếp từ gần đến xa. Bạn xem chi tiết các cửa hàng và giá bên dưới nhé:"
            else:
                answer = f"Mình tìm thấy một số sản phẩm {kw_display}đang bán gần bạn. Bạn xem chi tiết các cửa hàng và giá bên dưới nhé:"
        elif not has_user_loc and (constraints.has_location or is_location_intent(request.question)):
            answer = "Để tìm chính xác cửa hàng gần bạn nhất, bạn có thể bật vị trí nhé. Dưới đây là các sản phẩm phù hợp đang bán trên hệ thống:"
        elif effective_discounted_only:
            answer = "Dưới đây là các sản phẩm đang có ưu đãi giảm giá tốt dành cho bạn:"
        elif effective_max_price is not None:
            answer = f"Dưới đây là các sản phẩm phù hợp với mức giá dưới {money(effective_max_price)}:"
        else:
            answer = f"Mình tìm thấy các sản phẩm {kw_display}phù hợp đang mở bán. Bạn xem chi tiết bên dưới nhé:"

        # Append concise factual context only when specifically requested
        if selection_intent == "price" and selected:
            first_lot = selected[0].lots[0]
            answer += f"\n(Mức giá hiện tại: {money(first_lot.price)})"
        elif selection_intent == "stock" and selected:
            first_lot = selected[0].lots[0]
            answer += f"\n(Lô sản phẩm hiện còn khoảng {first_lot.stock} đơn vị)"
        elif selection_intent == "expiry" and selected:
            first_lot = selected[0].lots[0]
            answer += f"\n(Hạn dùng của lô sản phẩm: {first_lot.expiry.astimezone(VIETNAM):%d/%m/%Y %H:%M})"

        timings["total"] = time.time() - t_start
        self.last_diagnostics = DiagnosticMetrics(
            question=request.question,
            intent=selection_intent,
            index_name=getattr(self.search, "settings", None) and getattr(self.search.settings, "search_index", "stillgood-products") or "stillgood-products",
            search_hits_count=hits_count,
            valid_product_ids_count=len(valid_doc_ids),
            verified_products_count=len(verified_map),
            rejected_api_error_count=api_errors,
            rejected_expired_or_oos_count=rejected_expired,
            rejected_filter_count=rejected_filter,
            sent_to_llm_count=len(candidate_products),
            selected_by_llm_count=len(selected),
            fallback_used=fallback_used,
            timings=timings
        )

        return ChatResponse(answer=answer, products=sources)
