"""Bound payloads for small Azure student deployment token quotas."""
import json
import os
from pathlib import Path
from datetime import datetime, timedelta, timezone
from functools import lru_cache

import tiktoken
os.environ.setdefault("TIKTOKEN_CACHE_DIR", str(Path(__file__).resolve().parents[2] / ".cache" / "tiktoken"))

from app.core.prompts import SYSTEM_PROMPT


@lru_cache
def encoder(name):
    return tiktoken.get_encoding(name)


def token_count(text, encoding="o200k_base"):
    return len(encoder(encoding).encode(text, disallowed_special=()))


def embedding_batches(documents, budget=750):
    codec = encoder("cl100k_base")
    batch, texts, used = [], [], 0
    for document in documents:
        tokens = codec.encode(document["content"], disallowed_special=())[:budget]
        if batch and used + len(tokens) > budget:
            yield batch, texts
            batch, texts, used = [], [], 0
        batch.append(document)
        texts.append(codec.decode(tokens))
        used += len(tokens)
    if batch:
        yield batch, texts


class ContextBudgetError(ValueError):
    pass


def selection_payload(question, products, budget=650):
    selected = []
    vietnam = timezone(timedelta(hours=7))
    now_vietnam = datetime.now(vietnam).isoformat(timespec="minutes")
    def serialize():
        return json.dumps({"question": question, "now_vietnam": now_vietnam,
                           "VERIFIED_PRODUCTS": selected},
                          ensure_ascii=False, separators=(",", ":"))
    for product in products:
        lot = product.lots[0]
        item = {
            "id": product.id,
            "name": product.name[:160],
            "content": product.content[:180],
            "price": lot.price,
            "stock": lot.stock,
            "expiry": lot.expiry.astimezone(vietnam).isoformat()
        }
        if lot.discount_percent > 0:
            item["discount_percent"] = round(lot.discount_percent, 1)
        selected.append(item)
        if token_count(SYSTEM_PROMPT + serialize()) + 32 > budget:
            selected.pop()
            break
    if products and not selected:
        raise ContextBudgetError("Question/context exceeds the configured model quota")
    return serialize()
