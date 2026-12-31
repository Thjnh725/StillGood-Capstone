import type { Product, Raw, Store } from "./api";

export type Catalog = {
  products: Product[];
  stores: Store[];
  categories: Raw[];
  total: number;
};
type Entry = { page: number; savedAt: number; data: Catalog };
type Saved = { lastPage: number; entries: Entry[] };
export const CATALOG_FRESH_MS = 30_000;
const MAX_AGE_MS = 10 * 60_000;
const MAX_CHARS = 250_000; // At most ~500 KB of UTF-16 text, URLs only (no image blobs).

function valid(data: Catalog) {
  return (
    data &&
    Number.isFinite(data.total) &&
    data.total >= 0 &&
    Array.isArray(data.products) &&
    data.products.length <= 20 &&
    data.products.every(
      (p) =>
        p &&
        Number.isFinite(p.id) &&
        [p.name, p.image, p.category, p.description, p.unit].every(
          (v) => typeof v === "string",
        ) &&
        [p.storeId, p.categoryId, p.original, p.discount].every(
          Number.isFinite,
        ) &&
        (p.price === null || Number.isFinite(p.price)) &&
        Array.isArray(p.lots) &&
        p.lots.every(
          (l) =>
            l &&
            typeof l.expiry === "string" &&
            (l.availableUntil === undefined || typeof l.availableUntil === "string") &&
            [l.id, l.stock, l.price, l.discount].every(Number.isFinite),
        ),
    ) &&
    Array.isArray(data.stores) &&
    data.stores.every(
      (s) =>
        s &&
        Number.isFinite(s.id) &&
        [s.name, s.address, s.image, s.description].every(
          (v) => typeof v === "string",
        ) &&
        (s.latitude == null ||
          (Number.isFinite(s.latitude) && Math.abs(s.latitude) <= 90)) &&
        (s.longitude == null ||
          (Number.isFinite(s.longitude) && Math.abs(s.longitude) <= 180)) &&
        (s.categories === undefined ||
          (Array.isArray(s.categories) &&
            s.categories.every(
              (c) =>
                c &&
                Number.isFinite(c.id) &&
                typeof c.name === "string" &&
                Number.isFinite(c.count),
            ))),
    ) &&
    Array.isArray(data.categories) &&
    data.categories.every(
      (c) =>
        c && Number.isFinite(c.maDanhMuc) && typeof c.tenDanhMuc === "string",
    )
  );
}

/** Only public catalog data belongs here; never pass sessions, carts or profiles. */
export function createCatalogCache(
  source: string,
  storage: () =>
    Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined = () =>
    typeof window === "undefined" ? undefined : window.localStorage,
  now = () => Date.now(),
) {
  const key = `stillgood:catalog:v2:${source}`;
  let saved: Saved | undefined;
  const pending = new Map<number, Promise<Catalog>>();
  function state() {
    if (!saved) {
      saved = { lastPage: 1, entries: [] };
      try {
        const text = storage()?.getItem(key);
        if (text && text.length <= MAX_CHARS) {
          const parsed = JSON.parse(text) as Saved;
          if (
            Number.isInteger(parsed.lastPage) &&
            parsed.lastPage > 0 &&
            Array.isArray(parsed.entries) &&
            parsed.entries.length <= 3 &&
            parsed.entries.every(
              (e) =>
                e &&
                Number.isInteger(e.page) &&
                e.page > 0 &&
                Number.isFinite(e.savedAt) &&
                valid(e.data),
            )
          )
            saved = parsed;
        }
      } catch {
        /* Disabled storage or malformed JSON must not block shopping. */
      }
    }
    saved.entries = saved.entries.filter(
      (e) => now() >= e.savedAt && now() - e.savedAt < MAX_AGE_MS,
    );
    return saved;
  }
  function persist() {
    const value = state();
    let text = JSON.stringify(value);
    while (text.length > MAX_CHARS && value.entries.length) {
      value.entries.pop();
      text = JSON.stringify(value);
    }
    try {
      storage()?.setItem(key, text);
    } catch {
      /* Keep the in-memory fallback. */
    }
  }
  function read(page: number) {
    return state().entries.find((e) => e.page === page);
  }
  function write(page: number, data: Catalog) {
    // Explicit allowlist prevents accidental persistence of fields added by API responses.
    const clean: Catalog = {
      total: data.total,
      products: data.products.map((p) => ({
        id: p.id,
        storeId: p.storeId,
        name: p.name,
        category: p.category,
        categoryId: p.categoryId,
        original: p.original,
        price: p.price,
        discount: p.discount,
        image: p.image,
        description: p.description,
        unit: p.unit,
        brand: p.brand,
        images: p.images,
        rating: p.rating,
        reviewCount: p.reviewCount,
        soldCount: p.soldCount,
        lots: p.lots.map((l) => ({
          id: l.id,
          expiry: l.expiry,
          availableUntil: l.availableUntil,
          stock: l.stock,
          price: l.price,
          discount: l.discount,
        })),
      })),
      stores: data.stores.map((s) => ({
        id: s.id,
        name: s.name,
        address: s.address,
        image: s.image,
        description: s.description,
        latitude: s.latitude,
        longitude: s.longitude,
        joinedAt: s.joinedAt,
        productCount: s.productCount,
        locked: s.locked,
        lockedUntil: s.lockedUntil,
        categories: s.categories?.map((c) => ({
          id: c.id,
          name: c.name,
          count: c.count,
        })),
      })),
      categories: data.categories.map((c) => ({
        maDanhMuc: c.maDanhMuc,
        tenDanhMuc: c.tenDanhMuc,
      })),
    };
    if (!valid(clean)) return;
    const value = state();
    value.entries = [
      { page, savedAt: now(), data: clean },
      ...value.entries.filter((e) => e.page !== page),
    ].slice(0, 3);
    persist();
  }
  return {
    read,
    write,
    lastPage: () =>
      state().entries.some((e) => e.page === state().lastPage)
        ? state().lastPage
        : 1,
    rememberPage(page: number) {
      state().lastPage = page;
      persist();
    },
    async load(page: number, fetcher: () => Promise<Catalog>) {
      const cached = read(page);
      if (cached && now() - cached.savedAt < CATALOG_FRESH_MS)
        return cached.data;
      let task = pending.get(page);
      if (!task) {
        task = fetcher()
          .then((data) => {
            write(page, data);
            return data;
          })
          .finally(() => pending.delete(page));
        pending.set(page, task);
      }
      return task;
    },
  };
}
