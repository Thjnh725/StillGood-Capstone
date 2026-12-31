"""Environment configuration. Secret values are never included in API responses."""
import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from pydantic import BaseModel, Field, SecretStr

ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseModel):
    laravel_base_url: str = "http://localhost:5099"
    storefront_url: str = "http://localhost:3000"
    openai_base_url: str = "https://example.openai.azure.com/openai/v1/"
    openai_key: SecretStr = SecretStr("")
    embedding_deployment: str = "stillgood-embedding"
    chat_deployment: str = "gpt-4.1-mini"
    search_endpoint: str = "https://example.search.windows.net"
    search_key: SecretStr = SecretStr("")
    search_index: str = "stillgood-products"
    service_key: SecretStr = SecretStr("")
    admin_key: SecretStr = SecretStr("")
    timeout: float = Field(default=30, gt=0, le=120)
    retrieval_top: int = Field(default=8, ge=1, le=20)
    sync_max_pages: int = Field(default=200, ge=1, le=1000)
    embedding_batch_tokens: int = Field(default=750, ge=100, le=100000)
    llm_input_tokens: int = Field(default=650, ge=400, le=20000)


@lru_cache
def get_settings() -> Settings:
    load_dotenv(ROOT / ".env")
    return Settings(
        laravel_base_url=os.getenv("API_V2_BASE_URL", Settings().laravel_base_url).rstrip("/"),
        storefront_url=os.getenv("STOREFRONT_URL", Settings().storefront_url).rstrip("/"),
        openai_base_url=os.getenv("AZURE_OPENAI_BASE_URL", Settings().openai_base_url),
        openai_key=os.getenv("AZURE_OPENAI_API_KEY", ""),
        embedding_deployment=os.getenv("AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "stillgood-embedding"),
        chat_deployment=os.getenv("AZURE_OPENAI_CHAT_DEPLOYMENT", "gpt-4.1-mini"),
        search_endpoint=os.getenv("AZURE_SEARCH_ENDPOINT", Settings().search_endpoint),
        search_key=os.getenv("AZURE_SEARCH_ADMIN_KEY", ""),
        search_index=os.getenv("AZURE_SEARCH_INDEX_NAME", "stillgood-products"),
        service_key=os.getenv("AI_SERVICE_API_KEY", ""),
        admin_key=os.getenv("AI_SERVICE_ADMIN_KEY", ""),
        timeout=os.getenv("UPSTREAM_TIMEOUT_SECONDS", "30"),
        retrieval_top=os.getenv("RETRIEVAL_TOP_K", "8"),
        sync_max_pages=os.getenv("SYNC_MAX_PAGES", "200"),
        embedding_batch_tokens=os.getenv("EMBEDDING_BATCH_TOKEN_BUDGET", "750"),
        llm_input_tokens=os.getenv("LLM_INPUT_TOKEN_BUDGET", "650"),
    )
