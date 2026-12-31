"""Explicit integration check; excluded from unittest discovery. Uses real Azure calls."""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient
from app.main import app
from app.core.config import get_settings
from app.core.runtime import get_runtime


def main():
    settings = get_settings()
    runtime = get_runtime()
    headers = {"X-AI-Service-Key": settings.service_key.get_secret_value()}
    with TestClient(app) as client:
        print("Health:", client.get("/health").status_code, flush=True)
        snapshot = runtime.search.snapshot()
        real = [key for key in snapshot if key.startswith("product-")]
        demos = [key for key in snapshot if key.startswith("demo-product-")]
        print(json.dumps({"real_documents": len(real), "demo_ids": demos}), flush=True)
        assert real and not demos, "Index is not ready"
        for question in ["Có mì rau củ nào không?", "Có tàu vũ trụ nào không?"]:
            for attempt in range(6):
                response = client.post("/api/v1/chat", json={"question": question}, headers=headers)
                if response.status_code != 429:
                    break
                delay = int(response.headers.get("Retry-After", "60")) + 1
                print(f"Provider quota: wait {delay}s before retry", flush=True)
                time.sleep(delay)
            print(json.dumps({"question": question, "status": response.status_code,
                              "response": response.json()}, ensure_ascii=True), flush=True)
            assert response.status_code == 200
            if question == "Có mì rau củ nào không?":
                assert response.json()["products"], "Expected a real matching product"
            else:
                assert not response.json()["products"], "Unrelated query must not recommend groceries"
            for product in response.json()["products"]:
                assert product["id"] in real
        print("Live API smoke passed", flush=True)


if __name__ == "__main__":
    main()
