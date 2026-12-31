import unittest
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.main import app
from app.core.config import Settings, get_settings
from app.api.routes import runtime_dependency
from app.schemas.chat import ChatResponse
from app.schemas.sync import SyncReport
from openai import RateLimitError


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.calls = []
        def ask(request):
            self.calls.append(request.question)
            return ChatResponse(answer="OK")
        self.runtime = SimpleNamespace(chat=SimpleNamespace(ask=ask),
            search=SimpleNamespace(validate_index=lambda: None, ensure_metadata_fields=lambda: None),
            sync=SimpleNamespace(run=lambda **kwargs: SyncReport(
                fetched=1, indexed=1, unchanged=0, deleted_stale=0, deleted_demos=3)))
        app.dependency_overrides[get_settings] = lambda: Settings(service_key="test-service", admin_key="test-admin")
        app.dependency_overrides[runtime_dependency] = lambda: self.runtime
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()
        self.client.close()

    def test_health_and_openapi(self):
        self.assertEqual(self.client.get("/health").status_code, 200)
        schema = self.client.get("/openapi.json").json()
        self.assertIn("/api/v1/chat", schema["paths"])

    def test_chat_auth_and_trim(self):
        self.assertEqual(self.client.post("/api/v1/chat", json={"question": "bánh"}).status_code, 401)
        response = self.client.post("/api/v1/chat", json={"question": " bánh "},
                                    headers={"X-AI-Service-Key": "test-service"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"answer": "OK", "products": []})
        self.assertEqual(self.calls, ["bánh"])

    def test_whitespace_and_negative_budget_are_rejected(self):
        for payload in [{"question": "   "}, {"question": "bánh", "max_price": -1}]:
            self.assertEqual(self.client.post("/api/v1/chat", json=payload,
                headers={"X-AI-Service-Key": "test-service"}).status_code, 422)
        self.assertEqual(self.calls, [])

    def test_sync_requires_separate_admin_key(self):
        response = self.client.post("/api/v1/catalog/sync", json={},
                                   headers={"X-AI-Service-Key": "test-service"})
        self.assertEqual(response.status_code, 401)
        response = self.client.post("/api/v1/catalog/sync", json={},
                                   headers={"X-AI-Admin-Key": "test-admin"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["deleted_demos"], 3)

    def test_upstream_error_does_not_leak_secrets(self):
        def fail(request):
            raise RuntimeError("secret-key-from-upstream")
        self.runtime.chat.ask = fail
        response = self.client.post("/api/v1/chat", json={"question": "bánh"},
                                   headers={"X-AI-Service-Key": "test-service"})
        self.assertEqual(response.status_code, 502)
        self.assertNotIn("secret-key", response.text)

    def test_provider_quota_is_reported_as_429_with_retry_hint(self):
        def fail(request):
            raise RateLimitError("upstream internal quota detail", response=SimpleNamespace(
                headers={"retry-after": "30"}, status_code=429, request=SimpleNamespace()), body=None)
        self.runtime.chat.ask = fail
        response = self.client.post("/api/v1/chat", json={"question": "bánh"},
                                   headers={"X-AI-Service-Key": "test-service"})
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.headers["Retry-After"], "30")
        self.assertNotIn("upstream internal", response.text)

    def test_openapi_security_schemes_are_distinct(self):
        schema = self.client.get("/openapi.json").json()
        security_schemes = schema.get("components", {}).get("securitySchemes", {})
        self.assertIn("ServiceApiKey", security_schemes)
        self.assertIn("AdminApiKey", security_schemes)
        self.assertEqual(security_schemes["ServiceApiKey"]["name"], "X-AI-Service-Key")
        self.assertEqual(security_schemes["ServiceApiKey"]["type"], "apiKey")
        self.assertEqual(security_schemes["AdminApiKey"]["name"], "X-AI-Admin-Key")
        self.assertEqual(security_schemes["AdminApiKey"]["type"], "apiKey")

        # Verify chat endpoint references ServiceApiKey
        chat_post = schema["paths"]["/api/v1/chat"]["post"]
        chat_security = [list(item.keys())[0] for item in chat_post.get("security", [])]
        self.assertIn("ServiceApiKey", chat_security)
        self.assertNotIn("AdminApiKey", chat_security)

        # Verify sync endpoint references AdminApiKey
        sync_post = schema["paths"]["/api/v1/catalog/sync"]["post"]
        sync_security = [list(item.keys())[0] for item in sync_post.get("security", [])]
        self.assertIn("AdminApiKey", sync_security)
        self.assertNotIn("ServiceApiKey", sync_security)

    def test_chat_endpoint_requires_service_key_not_admin(self):
        # Admin key must NOT satisfy Service key requirement
        response = self.client.post("/api/v1/chat", json={"question": "bánh"},
                                    headers={"X-AI-Admin-Key": "test-admin"})
        self.assertEqual(response.status_code, 401)
        response = self.client.post("/api/v1/chat", json={"question": "bánh"},
                                    headers={"X-AI-Service-Key": "test-service"})
        self.assertEqual(response.status_code, 200)

    def test_health_requires_no_key(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok", "service": "stillgood-ai-service"})
