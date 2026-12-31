import { list, num, raw, type Raw } from "../../lib/api";

/** Inventory must cover every product in the store, not only the first API page. */
export async function loadStoreProducts(
  storeId: number,
  fetcher: (path: string) => Promise<unknown>,
) {
  const path = `/api/products/mine?storeId=${storeId}&pageSize=100`;
  const first = await fetcher(`${path}&page=1`);
  const items: Raw[] = [...list(first)];
  const total = num(raw(first).total);
  for (let page = 2; items.length < total; page++) {
    const next = list(await fetcher(`${path}&page=${page}`));
    if (!next.length)
      throw new Error(
        "Danh sách sản phẩm thay đổi trong lúc tải. Hãy tải lại lô hàng.",
      );
    items.push(...next);
  }
  return {
    items: [...new Map(items.map((p) => [num(p.maSanPham), p])).values()],
    total,
  };
}
