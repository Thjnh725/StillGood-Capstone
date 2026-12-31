"use client";
import { apiBase } from "../../lib/api";
import { createCatalogCache } from "../../lib/catalog-cache";

export const catalogCache = createCatalogCache(apiBase());
