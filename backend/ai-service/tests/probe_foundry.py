"""Small explicit quota diagnostic, never prints credentials."""
import sys
import json
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from openai import RateLimitError
from app.core.runtime import get_runtime
from app.schemas.chat import ChatRequest


if __name__ == "__main__":
    runtime = get_runtime()
    try:
        if "--embedding" in sys.argv:
            raw = runtime.ai.client.with_options(max_retries=0).embeddings.with_raw_response.create(
                model=runtime.ai.settings.embedding_deployment, input="test", dimensions=1536)
            print("Embedding probe:", len(raw.parse().data[0].embedding), flush=True)
            print({key: value for key, value in raw.headers.items()
                   if key.startswith("x-ratelimit")}, flush=True)
        elif "--rag" in sys.argv:
            print("Running RAG probe", flush=True)
            result = runtime.chat.ask(ChatRequest(question="Có mì rau củ nào không?"))
            print(json.dumps(result.model_dump(mode="json"), ensure_ascii=True), flush=True)
        else:
            raw = runtime.ai.client.chat.completions.with_raw_response.create(
                model=runtime.ai.settings.chat_deployment,
                messages=[{"role": "user", "content": "Say OK"}], max_completion_tokens=16)
            print("Chat probe:", raw.parse().choices[0].message.content, flush=True)
            print({key: value for key, value in raw.headers.items()
                   if key.startswith("x-ratelimit")}, flush=True)
    except RateLimitError as exc:
        print("Chat rate limit:", exc.code, (exc.body or {}).get("message"),
              "retry-after:", exc.response.headers.get("retry-after"), flush=True)
        print({key: value for key, value in exc.response.headers.items()
               if key.startswith("x-ratelimit")}, flush=True)
    finally:
        runtime.close()
