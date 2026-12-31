from threading import Lock
import logging

from app.schemas.sync import SyncReport
from app.services.catalog_service import parse_date
from app.core.tokens import embedding_batches

logger = logging.getLogger(__name__)

DEMO_IDS = ("demo-product-001", "demo-product-002", "demo-product-003")


class SyncBusyError(Exception):
    pass


class SyncService:
    def __init__(self, catalog, search, ai, embedding_token_budget=750):
        self.catalog, self.search, self.ai = catalog, search, ai
        self._lock = Lock()
        self.embedding_token_budget = embedding_token_budget

    def run(self, remove_demos=False):
        if not self._lock.acquire(blocking=False):
            raise SyncBusyError("A sync is already running")
        try:
            return self._run(remove_demos)
        finally:
            self._lock.release()

    def _run(self, remove_demos):
        products = self.catalog.fetch_all()  # Complete snapshot before any deletion.
        previous = self.search.snapshot()
        if not products and any(key.startswith("product-") for key in previous):
            raise ValueError("Empty upstream snapshot; refusing to erase the managed catalog")
        desired = {p.id: p.document() for p in products}
        changed = [doc for key, doc in desired.items()
                   if previous.get(key, {}).get("content") != doc["content"]
                   or previous.get(key, {}).get("storeId") != doc["storeId"]]
        changed_ids = {doc["id"] for doc in changed}
        metadata = [{"id": key, "price": doc["price"], "expiry": doc["expiry"], "lotId": doc["lotId"],
                     "storeName": doc.get("storeName"), "storeAddress": doc.get("storeAddress"),
                     "storeLocation": doc.get("storeLocation")}
                    for key, doc in desired.items() if key not in changed_ids
                    and (previous[key].get("price") != doc["price"]
                         or previous[key].get("lotId") != doc["lotId"]
                         or parse_date(previous[key].get("expiry")) != parse_date(doc["expiry"])
                         or previous[key].get("storeName") != doc.get("storeName")
                         or previous[key].get("storeAddress") != doc.get("storeAddress")
                         or previous[key].get("storeLocation") != doc.get("storeLocation"))]
        logger.info("Catalog: %d fetched, %d need embeddings, %d metadata updates",
                    len(products), len(changed), len(metadata))
        for start in range(0, len(metadata), 100):
            self.search.merge(metadata[start:start + 100])
        uploaded = 0
        for batch, texts in embedding_batches(changed, self.embedding_token_budget):
            vectors = self.ai.embed(texts, wait_for_quota=True)
            if len(vectors) != len(batch):
                raise ValueError("Embedding batch length mismatch")
            self.search.upload([{**doc, "contentVector": vector}
                                for doc, vector in zip(batch, vectors)])
            uploaded += len(batch)
            logger.info("Embedded/uploaded: %d/%d", uploaded, len(changed))
        stale = [key for key in previous if key.startswith("product-") and key not in desired]
        demos = [key for key in DEMO_IDS if key in previous] if remove_demos else []
        # Only runs after every upload succeeded. Never delete another owner's documents.
        self.search.delete(stale + demos)
        return SyncReport(fetched=len(products), indexed=len(changed),
                          metadata_updated=len(metadata),
                          unchanged=len(products) - len(changed) - len(metadata),
                          deleted_stale=len(stale), deleted_demos=len(demos))
