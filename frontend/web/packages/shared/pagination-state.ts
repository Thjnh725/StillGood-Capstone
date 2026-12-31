export function paginate<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize: number,
) {
  const size = Number.isFinite(pageSize)
    ? Math.max(1, Math.floor(pageSize))
    : 10;
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const page = Number.isFinite(requestedPage)
    ? Math.max(1, Math.min(Math.floor(requestedPage), totalPages))
    : 1;
  const start = (page - 1) * size;
  return { items: items.slice(start, start + size), page, totalPages, start };
}
