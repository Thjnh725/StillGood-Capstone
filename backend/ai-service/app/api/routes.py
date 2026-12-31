import logging
import secrets
from typing import Annotated

from azure.core.exceptions import HttpResponseError
from fastapi import APIRouter, Depends, HTTPException, Security
from fastapi.security import APIKeyHeader
from openai import RateLimitError
from threading import Lock

from app.core.config import Settings, get_settings
from app.core.runtime import Runtime, get_runtime
from app.schemas.chat import ChatRequest, ChatResponse
from app.schemas.sync import SyncReport, SyncRequest
from app.services.sync_service import SyncBusyError
from app.core.tokens import ContextBudgetError

router = APIRouter(prefix="/api/v1")
logger = logging.getLogger(__name__)
service_header = APIKeyHeader(name="X-AI-Service-Key", scheme_name="ServiceApiKey", auto_error=False)
admin_header = APIKeyHeader(name="X-AI-Admin-Key", scheme_name="AdminApiKey", auto_error=False)
_runtime_lock = Lock()


def _authorize(supplied, expected):
    if not expected:
        raise HTTPException(503, "Service authentication is not configured")
    if not supplied or not secrets.compare_digest(supplied.encode(), expected.encode()):
        raise HTTPException(401, "Invalid service key")


def require_service(settings: Annotated[Settings, Depends(get_settings)],
                    key: Annotated[str | None, Security(service_header)]):
    _authorize(key, settings.service_key.get_secret_value())


def require_admin(settings: Annotated[Settings, Depends(get_settings)],
                  key: Annotated[str | None, Security(admin_header)]):
    _authorize(key, settings.admin_key.get_secret_value())


def runtime_dependency():
    try:
        with _runtime_lock:
            return get_runtime()
    except Exception as exc:
        logger.error("[STAGE: runtime_init] Runtime initialization failed (%s)", type(exc).__name__)
        raise HTTPException(503, "AI dependencies are not configured") from None


@router.post("/chat", response_model=ChatResponse, dependencies=[Depends(require_service)])
def chat(request: ChatRequest, runtime: Annotated[Runtime, Depends(runtime_dependency)]):
    try:
        return runtime.chat.ask(request)
    except ContextBudgetError as exc:
        logger.warning("[STAGE: request_validation] Context budget exceeded: %s", exc)
        raise HTTPException(422, "Câu hỏi quá dài so với quota AI hiện tại. Hãy hỏi ngắn hơn.") from None
    except RateLimitError as exc:
        logger.warning("[STAGE: llm_selection] Rate limit reached: %s", type(exc).__name__)
        try:
            retry_after = str(min(300, max(1, int(float(exc.response.headers.get("retry-after", "60"))))))
        except (ValueError, TypeError, OverflowError):
            retry_after = "60"
        raise HTTPException(429, "Azure đang giới hạn tốc độ. Vui lòng chờ rồi thử lại.",
                            headers={"Retry-After": retry_after}) from None
    except HttpResponseError as exc:
        logger.error("[STAGE: azure_search] Azure Search HTTP %s: %s", exc.status_code, exc.message)
        if exc.status_code == 429:
            raise HTTPException(429, "Hệ thống tìm kiếm đang bận. Vui lòng thử lại sau.", headers={"Retry-After": "10"}) from None
        raise HTTPException(502, "Không thể kết nối hệ thống tìm kiếm lúc này. Vui lòng thử lại.") from None
    except Exception as exc:
        logger.error("[STAGE: chat_pipeline] Unhandled failure (%s: %s)", type(exc).__name__, exc)
        raise HTTPException(502, "Không thể kiểm tra dữ liệu hoặc gọi AI lúc này. Vui lòng thử lại.") from None


@router.post("/catalog/sync", response_model=SyncReport, dependencies=[Depends(require_admin)])
def sync_catalog(request: SyncRequest, runtime: Annotated[Runtime, Depends(runtime_dependency)]):
    try:
        runtime.search.validate_index()
        runtime.search.ensure_metadata_fields()
        return runtime.sync.run(remove_demos=request.remove_demo_documents)
    except SyncBusyError:
        raise HTTPException(409, "A catalog sync is already running") from None
    except HttpResponseError as exc:
        logger.error("[STAGE: sync_pipeline] Azure Search error (%s): %s", exc.status_code, exc.message)
        raise HTTPException(502, "Lỗi kết nối Azure Search khi đồng bộ.") from None
    except Exception as exc:
        logger.error("[STAGE: sync_pipeline] Catalog sync failure (%s: %s)", type(exc).__name__, exc)
        raise HTTPException(502, "Catalog sync failed; inspect upstream availability and retry") from None
