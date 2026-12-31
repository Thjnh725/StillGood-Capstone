export const REVIEWS_PER_PAGE = 4;

export interface PaginatedReviews<T> {
  items: T[];
  page: number;
  total: number;
  totalPages: number;
  start: number;
  end: number;
}

export function paginateReviews<T>(
  items: readonly T[],
  requestedPage: number,
  pageSize = REVIEWS_PER_PAGE,
): PaginatedReviews<T> {
  const safeSize =
    Number.isFinite(pageSize) && pageSize >= 1
      ? Math.floor(pageSize)
      : REVIEWS_PER_PAGE;
  const total = items.length;
  if (total === 0) {
    return {
      items: [],
      page: 1,
      total: 0,
      totalPages: 1,
      start: 0,
      end: 0,
    };
  }
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const normalized = Number.isFinite(requestedPage)
    ? Math.floor(requestedPage)
    : 1;
  const page = Math.min(totalPages, Math.max(1, normalized));
  const offset = (page - 1) * safeSize;
  const sliced = items.slice(offset, offset + safeSize);
  return {
    items: sliced,
    page,
    total,
    totalPages,
    start: offset + 1,
    end: offset + sliced.length,
  };
}

export type PaginationToken = number | "ellipsis";

export function paginationWindow(
  page: number,
  totalPages: number,
  maxButtons = 5,
): PaginationToken[] {
  if (totalPages <= 1) return [1];
  const windowSize = Math.max(1, Math.floor(maxButtons));
  if (totalPages <= windowSize) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }
  const current = Math.min(totalPages, Math.max(1, Math.floor(page)));
  const start = Math.max(
    1,
    Math.min(current - Math.floor(windowSize / 2), totalPages - windowSize + 1),
  );
  const end = Math.min(totalPages, start + windowSize - 1);
  const tokens: PaginationToken[] = [];
  if (start > 1) {
    tokens.push(1);
    if (start > 2) tokens.push("ellipsis");
  }
  for (let p = start; p <= end; p++) {
    tokens.push(p);
  }
  if (end < totalPages) {
    if (end < totalPages - 1) tokens.push("ellipsis");
    tokens.push(totalPages);
  }
  return tokens;
}
