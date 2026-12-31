"""Run administrative work without exposing keys in command-line arguments."""
import argparse
import json
import secrets
import sys
import logging

from dotenv import dotenv_values
from app.core.config import ROOT

from app.core.runtime import get_runtime


def compare_catalog(source_ids, documents):
    indexed = {key for key in documents if key.startswith("product-")}
    return {"source_products": len(source_ids), "indexed_products": len(indexed),
            "missing_ids": sorted(source_ids - indexed),
            "extra_owned_ids": sorted(indexed - source_ids),
            "demo_ids": sorted(key for key in documents if key.startswith("demo-product-")),
            "products_with_price_and_expiry": sum(
                documents[key].get("price") is not None
                and documents[key].get("expiry") is not None
                and documents[key].get("lotId") is not None for key in source_ids & indexed)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["sync", "status", "verify", "init-keys"])
    parser.add_argument("--remove-demos", action="store_true")
    args = parser.parse_args()
    if args.command == "init-keys":
        path = ROOT / ".env"
        values = dotenv_values(path)
        with path.open("a", encoding="utf-8") as handle:
            for name in ("AI_SERVICE_API_KEY", "AI_SERVICE_ADMIN_KEY"):
                if not values.get(name):
                    handle.write(f"\n{name}={secrets.token_urlsafe(32)}\n")
        print("Service/admin keys are configured in local .env (values hidden).")
        return
    runtime = get_runtime()
    try:
        runtime.search.validate_index()
        if args.command == "sync":
            runtime.search.ensure_metadata_fields()
            report = runtime.sync.run(remove_demos=args.remove_demos)
            print(report.model_dump_json(indent=2))
        elif args.command == "verify":
            source_ids = {product.id for product in runtime.catalog.fetch_all()}
            report = compare_catalog(source_ids, runtime.search.snapshot())
            print(json.dumps(report, indent=2), flush=True)
            if report["missing_ids"] or report["extra_owned_ids"] or report["demo_ids"]:
                raise ValueError("Catalog and Search IDs do not match")
        else:
            documents = runtime.search.snapshot()
            print(json.dumps({"documents": len(documents),
                              "service_document_count": runtime.search.client.get_document_count(),
                              "real_products": sum(k.startswith("product-") for k in documents),
                              "demo_ids": [k for k in documents if k.startswith("demo-product-")]}, indent=2))
    finally:
        runtime.close()
        get_runtime.cache_clear()


if __name__ == "__main__":
    logging.basicConfig(level=logging.WARNING, format="%(message)s")
    logging.getLogger("app.services.sync_service").setLevel(logging.INFO)
    logging.getLogger("app.services.azure_service").setLevel(logging.INFO)
    try:
        main()
    except Exception as exc:
        print(f"Operation failed ({type(exc).__name__}); verify configuration/upstream availability.", file=sys.stderr)
        sys.exit(1)
