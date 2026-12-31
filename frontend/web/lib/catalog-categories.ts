export function isVisibleCatalogCategory(name: string): boolean {
  const normalized = name.trim().toLocaleLowerCase("vi");
  return normalized !== "chưa phân loại" && !normalized.includes("thịt") && !normalized.includes("hải sản") && normalized !== "cá";
}

export function resolveCatalogCategory(name: string): string {
  return isVisibleCatalogCategory(name) ? name : "Tất cả";
}
