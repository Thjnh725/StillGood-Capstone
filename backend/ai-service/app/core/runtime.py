from dataclasses import dataclass
from functools import lru_cache

from app.core.config import get_settings
from app.services.azure_service import AzureProducts, FoundryAI
from app.services.v2_catalog import V2Catalog
from app.services.chat_service import ChatService
from app.services.sync_service import SyncService


@dataclass
class Runtime:
    catalog: V2Catalog
    search: AzureProducts
    ai: FoundryAI
    chat: ChatService
    sync: SyncService

    def close(self):
        self.catalog.close()
        self.search.close()
        self.ai.close()


@lru_cache
def get_runtime():
    settings = get_settings()
    if not settings.openai_key.get_secret_value() or not settings.search_key.get_secret_value():
        raise RuntimeError("Missing upstream credentials")
    catalog = V2Catalog(settings.laravel_base_url, timeout=settings.timeout,
                             max_pages=settings.sync_max_pages)
    search = AzureProducts(settings)
    ai = FoundryAI(settings)
    return Runtime(catalog, search, ai,
                   ChatService(catalog, search, ai, settings.retrieval_top, settings.storefront_url),
                   SyncService(catalog, search, ai, settings.embedding_batch_tokens))
