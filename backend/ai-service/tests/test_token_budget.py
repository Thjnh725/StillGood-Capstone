import json
import unittest
from datetime import datetime, timezone

from app.core.tokens import embedding_batches, selection_payload, token_count
from app.core.prompts import SYSTEM_PROMPT
from tests.test_services import live_product


class TokenBudgetTests(unittest.TestCase):
    def test_embedding_batches_fit_the_configured_quota(self):
        docs = [{"id": str(i), "content": "Sản phẩm nguyên cám " * 150} for i in range(4)]
        batches = list(embedding_batches(docs, 750))
        self.assertEqual(sum(len(batch) for batch, texts in batches), 4)
        for batch, texts in batches:
            self.assertLessEqual(sum(token_count(text, "cl100k_base") for text in texts), 750)
            self.assertEqual(len(batch), len(texts))

    def test_selection_input_fits_small_chat_quota(self):
        products = [live_product().model_copy(update={"id": f"product-{i}"}) for i in range(8)]
        payload = selection_payload("Có bánh mì không?", products, 650)
        self.assertTrue(json.loads(payload)["VERIFIED_PRODUCTS"])
        self.assertLessEqual(token_count(SYSTEM_PROMPT + payload) + 32, 650)

    def test_expiry_keeps_time_and_vietnam_timezone(self):
        product = live_product()
        product.lots[0].expiry = datetime(2026, 10, 26, 20, tzinfo=timezone.utc)
        payload = json.loads(selection_payload("hạn dùng", [product], 650))
        self.assertEqual(payload["VERIFIED_PRODUCTS"][0]["expiry"], "2026-10-27T03:00:00+07:00")
        self.assertIn("now_vietnam", payload)
