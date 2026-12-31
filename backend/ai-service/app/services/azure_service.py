import json
import logging
import time
from typing import Literal

from azure.core.credentials import AzureKeyCredential
from azure.core.exceptions import HttpResponseError
from azure.search.documents import SearchClient
from azure.search.documents.indexes import SearchIndexClient
from azure.search.documents.indexes.models import SimpleField, SearchableField, SearchFieldDataType
from azure.search.documents.models import VectorizedQuery
from openai import OpenAI, RateLimitError
from pydantic import BaseModel, ConfigDict, Field

from app.core.prompts import SYSTEM_PROMPT
from app.core.tokens import selection_payload

logger = logging.getLogger(__name__)


class Selection(BaseModel):
    model_config = ConfigDict(extra="forbid")
    product_ids: list[str] = Field(max_length=5)
    intent: Literal["recommendation", "price", "stock", "expiry"]


class FoundryAI:
    def __init__(self, settings):
        self.settings = settings
        self.client = OpenAI(base_url=settings.openai_base_url,
                             api_key=settings.openai_key.get_secret_value(),
                             timeout=settings.timeout, max_retries=0)

    def embed(self, texts, *, wait_for_quota=False):
        if not texts:
            return []
        for attempt in range(12):
            try:
                response = self.client.embeddings.create(
                    model=self.settings.embedding_deployment, input=texts, dimensions=1536)
                break
            except RateLimitError as exc:
                if not wait_for_quota or attempt == 11:
                    raise
                headers = exc.response.headers
                try:
                    delay = float(headers.get("retry-after-ms", "0")) / 1000
                    delay = delay or float(headers.get("retry-after", "0"))
                except (TypeError, ValueError):
                    delay = 0
                delay = min(300, max(1, delay or min(60, 10 * (attempt + 1))))
                logger.warning("Embedding quota reached; waiting %.0fs (retry %d/11)", delay, attempt + 1)
                time.sleep(delay)
        vectors = [item.embedding for item in sorted(response.data, key=lambda item: item.index)]
        if len(vectors) != len(texts) or any(len(vector) != 1536 for vector in vectors):
            raise ValueError("Unexpected embedding dimensions or batch size")
        return vectors

    def select(self, question, products):
        payload = selection_payload(question, products, self.settings.llm_input_tokens)
        response = self.client.chat.completions.create(
            model=self.settings.chat_deployment,
            temperature=0,
            max_completion_tokens=128,
            messages=[{"role": "system", "content": SYSTEM_PROMPT},
                      {"role": "user", "content": payload}],
            response_format={"type": "json_schema", "json_schema": {
                "name": "product_selection", "strict": True,
                "schema": Selection.model_json_schema()}},
        )
        choice = response.choices[0]
        if choice.finish_reason != "stop" or not choice.message.content:
            raise ValueError("Model did not return a complete selection")
        selection = Selection.model_validate_json(choice.message.content)
        allowed = {product["id"] for product in json.loads(payload)["VERIFIED_PRODUCTS"]}
        if any(key not in allowed for key in selection.product_ids):
            raise ValueError("Model selected an ID absent from its context")
        return selection

    def close(self):
        self.client.close()


class AzureProducts:
    _fields_cache: set[str] | None = None
    _fields_cache_time: float = 0.0

    def __init__(self, settings):
        self.settings = settings
        self.client = SearchClient(settings.search_endpoint, settings.search_index,
                                   AzureKeyCredential(settings.search_key.get_secret_value()),
                                   connection_timeout=settings.timeout, read_timeout=settings.timeout)
        self._fields_cache: set[str] | None = None
        self._fields_cache_time: float = 0.0

    @staticmethod
    def _check(results):
        failures = [result.key for result in results if not result.succeeded]
        if failures:
            raise RuntimeError(f"Search batch failed for {len(failures)} documents")

    def _get_existing_fields(self) -> set[str]:
        cache = getattr(self, "_fields_cache", None)
        cache_time = getattr(self, "_fields_cache_time", 0.0)
        now = time.time()
        if cache is not None and now - cache_time < 300:
            return cache
        if not hasattr(self, "settings"):
            return set()
        try:
            with SearchIndexClient(self.settings.search_endpoint,
                    AzureKeyCredential(self.settings.search_key.get_secret_value())) as client:
                index = client.get_index(self.settings.search_index)
                fields = {field.name for field in index.fields}
                self._fields_cache = fields
                self._fields_cache_time = now
                return fields
        except Exception as e:
            logger.warning("Could not read index fields: %s", e)
            return set()

    def snapshot(self):
        existing = self._get_existing_fields()
        base_select = ["id", "content", "storeId", "price", "expiry", "lotId"]
        select_fields = [f for f in base_select if not existing or f in existing]
        for extra in ["storeName", "storeAddress", "storeLocation"]:
            if existing and extra in existing:
                select_fields.append(extra)

        documents = {}
        while True:
            # Match-all has tied scores. Avoid skip-based small pages, which can
            # repeat/omit IDs across replicas; exclude IDs already seen instead.
            condition = None
            if documents:
                keys = ",".join(documents).replace("'", "''")
                condition = f"not search.in(id, '{keys}', ',')"
            page = list(self.client.search(search_text="*", top=1000, filter=condition,
                select=select_fields))
            for doc in page:
                if doc["id"] in documents:
                    raise ValueError("Search snapshot repeated an already excluded ID")
                documents[doc["id"]] = dict(doc)
            if len(page) < 1000:
                return documents

    def upload(self, documents):
        if documents:
            self._check(self.client.upload_documents(documents))

    def merge(self, documents):
        if documents:
            self._check(self.client.merge_documents(documents))

    def ensure_metadata_fields(self):
        """Additive migration only: preserve existing documents and vectors."""
        with SearchIndexClient(self.settings.search_endpoint,
                AzureKeyCredential(self.settings.search_key.get_secret_value())) as client:
            index = client.get_index(self.settings.search_index)
            fields = {field.name: field for field in index.fields}
            additions = [
                SimpleField(name="price", type=SearchFieldDataType.Double, filterable=True, sortable=True),
                SimpleField(name="expiry", type=SearchFieldDataType.DateTimeOffset, filterable=True, sortable=True),
                SimpleField(name="lotId", type=SearchFieldDataType.String, filterable=True),
                SearchableField(name="storeName", type=SearchFieldDataType.String, filterable=True),
                SearchableField(name="storeAddress", type=SearchFieldDataType.String),
                SimpleField(name="storeLocation", type=SearchFieldDataType.GeographyPoint, filterable=True, sortable=True),
            ]
            missing = [field for field in additions if field.name not in fields]
            if missing:
                index.fields.extend(missing)
                client.create_or_update_index(index)
                self._fields_cache = {field.name for field in index.fields}
                self._fields_cache_time = time.time()
                logger.info("Added index metadata fields: %s", ", ".join(field.name for field in missing))

    def delete(self, ids):
        for start in range(0, len(ids), 100):
            self._check(self.client.delete_documents([{"id": key} for key in ids[start:start + 100]]))

    def retrieve(self, question, vector, top, user_location=None, radius_km=None):
        query = VectorizedQuery(vector=vector, k_nearest_neighbors=top, fields="contentVector")
        existing_fields = self._get_existing_fields()

        has_geo = not existing_fields or "storeLocation" in existing_fields
        has_store_name = not existing_fields or "storeName" in existing_fields
        has_store_addr = not existing_fields or "storeAddress" in existing_fields

        search_fields = ["name", "description", "content"]
        if has_store_name:
            search_fields.append("storeName")
        if has_store_addr:
            search_fields.append("storeAddress")

        select_fields = ["id", "name"]
        if not existing_fields or "storeId" in existing_fields:
            select_fields.append("storeId")
        if has_store_name:
            select_fields.append("storeName")
        if has_store_addr:
            select_fields.append("storeAddress")
        if has_geo:
            select_fields.append("storeLocation")

        filter_expr = None
        order_by = None
        if has_geo and user_location is not None and radius_km is not None:
            lat = user_location.latitude
            lon = user_location.longitude
            filter_expr = f"storeLocation ne null and geo.distance(storeLocation, geography'POINT({lon} {lat})') le {radius_km}"
            order_by = [f"geo.distance(storeLocation, geography'POINT({lon} {lat})') asc"]

        kwargs = {
            "search_text": question,
            "search_fields": search_fields,
            "vector_queries": [query],
            "select": select_fields,
            "top": top
        }
        if filter_expr:
            kwargs["filter"] = filter_expr
        if order_by:
            kwargs["order_by"] = order_by

        try:
            return list(self.client.search(**kwargs))
        except HttpResponseError as exc:
            # Fallback to standard core schema if index does not yet contain new fields
            logger.warning("Search with geo/extended fields failed (%s), falling back to core fields: %s", exc.status_code, exc.message)
            fallback_kwargs = {
                "search_text": question,
                "search_fields": ["name", "description", "content"],
                "vector_queries": [query],
                "select": ["id", "name"],
                "top": top
            }
            return list(self.client.search(**fallback_kwargs))

    def validate_index(self):
        with SearchIndexClient(self.settings.search_endpoint,
                AzureKeyCredential(self.settings.search_key.get_secret_value())) as client:
            index = client.get_index(self.settings.search_index)
        fields = {field.name: field for field in index.fields}
        required = {"id", "name", "description", "category", "brand", "storeId", "content", "contentVector"}
        if not required.issubset(fields) or fields["contentVector"].vector_search_dimensions != 1536:
            raise ValueError("Search index does not match the expected product schema")

    def close(self):
        self.client.close()
