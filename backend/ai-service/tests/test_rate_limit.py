import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from openai import RateLimitError
from app.services.azure_service import FoundryAI


class RateLimitTests(unittest.TestCase):
    def test_embedding_waits_and_retries_429(self):
        error = RateLimitError("rate limit", response=SimpleNamespace(
            headers={"retry-after": "2"}, status_code=429, request=SimpleNamespace()), body=None)
        ai = FoundryAI.__new__(FoundryAI)
        ai.settings = SimpleNamespace(embedding_deployment="test")
        create = Mock(side_effect=[error, SimpleNamespace(data=[SimpleNamespace(index=0, embedding=[0.1] * 1536)])])
        ai.client = SimpleNamespace(embeddings=SimpleNamespace(create=create))
        with patch("app.services.azure_service.time.sleep") as sleep:
            self.assertEqual(len(ai.embed(["test"], wait_for_quota=True)[0]), 1536)
            sleep.assert_called_once_with(2)
        self.assertEqual(create.call_count, 2)
