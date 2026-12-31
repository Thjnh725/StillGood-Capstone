
from contextlib import asynccontextmanager
from fastapi import FastAPI

from app.api.routes import router
from app.core.runtime import get_runtime


@asynccontextmanager
async def lifespan(app):
    yield
    if get_runtime.cache_info().currsize:
        get_runtime().close()
        get_runtime.cache_clear()

# Khởi tạo ứng dụng FastAPI
app = FastAPI(
    title="StillGood AI Service",
    version="1.0.1",
    description="Python API phục vụ AI Chatbot RAG",
    lifespan=lifespan,
)

app.include_router(router)


@app.get("/")
def root():
    return {"message": "StillGood AI Service"}

# API kiểm tra trạng thái server
@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "stillgood-ai-service"
    }
