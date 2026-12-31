export function catalogDefaults(path: string, query = "") {
  const hotDeals = path === "/tim-kiem" && !query.trim();
  return { sort: hotDeals ? "discount" : "featured", onlyDeals: hotDeals };
}
