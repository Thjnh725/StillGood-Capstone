import assert from "node:assert/strict";
import test from "node:test";
import {
  REVIEWS_PER_PAGE,
  paginateReviews,
  paginationWindow,
} from "../features/feedback/review-pagination.ts";

test("paginateReviews defaults to 4 reviews per page", () => {
  assert.equal(REVIEWS_PER_PAGE, 4);
  const reviews = Array.from({ length: 12 }, (_, i) => ({ id: i + 1 }));

  const p1 = paginateReviews(reviews, 1);
  assert.equal(p1.page, 1);
  assert.equal(p1.total, 12);
  assert.equal(p1.totalPages, 3);
  assert.equal(p1.start, 1);
  assert.equal(p1.end, 4);
  assert.deepEqual(
    p1.items.map((x) => x.id),
    [1, 2, 3, 4],
  );

  const p2 = paginateReviews(reviews, 2);
  assert.equal(p2.start, 5);
  assert.equal(p2.end, 8);
  assert.deepEqual(
    p2.items.map((x) => x.id),
    [5, 6, 7, 8],
  );

  const p3 = paginateReviews(reviews, 3);
  assert.equal(p3.start, 9);
  assert.equal(p3.end, 12);
  assert.deepEqual(
    p3.items.map((x) => x.id),
    [9, 10, 11, 12],
  );
});

test("paginateReviews handles empty lists and clamps out-of-range pages", () => {
  const empty = paginateReviews([], 3);
  assert.deepEqual(empty, {
    items: [],
    page: 1,
    total: 0,
    totalPages: 1,
    start: 0,
    end: 0,
  });

  const partial = Array.from({ length: 6 }, (_, i) => i + 1);
  const clampedHigh = paginateReviews(partial, 9);
  assert.equal(clampedHigh.page, 2);
  assert.equal(clampedHigh.totalPages, 2);
  assert.equal(clampedHigh.start, 5);
  assert.equal(clampedHigh.end, 6);
  assert.deepEqual(clampedHigh.items, [5, 6]);

  const clampedLow = paginateReviews(partial, -2);
  assert.equal(clampedLow.page, 1);
  assert.deepEqual(clampedLow.items, [1, 2, 3, 4]);
});

test("paginationWindow builds compact page ranges and ellipses cleanly", () => {
  assert.deepEqual(paginationWindow(1, 1), [1]);
  assert.deepEqual(paginationWindow(2, 3), [1, 2, 3]);
  assert.deepEqual(paginationWindow(1, 7), [1, 2, 3, 4, 5, "ellipsis", 7]);
  assert.deepEqual(paginationWindow(4, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(
    paginationWindow(5, 9),
    [1, "ellipsis", 3, 4, 5, 6, 7, "ellipsis", 9],
  );
  assert.deepEqual(paginationWindow(9, 9), [1, "ellipsis", 5, 6, 7, 8, 9]);
});
