import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { list, num, raw, request, str, type Raw } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";

export function SellerGlobalSearch() {
  const { sellerStore, viewOrder, setModal, setEditingProductId, setNewLotProductId, setOrderDetail, setLotProductFilter, setSellerTab, setSellerProducts } = useMarketplace();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<{ key: string; items: Raw[]; error: string }>({ key: "", items: [], error: "" });
  const input = useRef<HTMLInputElement>(null);
  const term = query.trim();
  const key = `${sellerStore}:${term}`;
  const visible = open && term.length >= 2;
  const loading = visible && result.key !== key;
  const items = loading ? [] : result.items;
  useEffect(() => {
    if (term.length < 2 || !sellerStore) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      request(`/api/seller/search?storeId=${sellerStore}&q=${encodeURIComponent(term)}`, { signal: controller.signal })
        .then(value => { if (!controller.signal.aborted) setResult({ key, items: list(raw(value).items), error: "" }); })
        .catch(error => { if (!controller.signal.aborted) setResult({ key, items: [], error: error instanceof Error ? error.message : "Không tìm được kết quả." }); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [term, sellerStore, key]);

  function choose(item: Raw) {
    setOpen(false);
    setQuery("");
    if (item.kind === "order") { void viewOrder(num(item.id)); return; }
    setOrderDetail(null);
    if (item.kind === "product") {
      const product = { ...raw(item.product), anhPhu: item.anhPhu };
      setSellerProducts(previous => [...previous.filter(p => num(p.maSanPham) !== num(item.id)), product]);
      setNewLotProductId(0);
      setEditingProductId(num(item.id));
      setModal("product");
    } else {
      const product = raw(item.product);
      setModal(null);
      setSellerProducts(previous => previous.some(p => num(p.maSanPham) === num(product.maSanPham)) ? previous : [...previous, product]);
      setLotProductFilter(product);
      setSellerTab("lots");
    }
  }
  return <div className="seller-global-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    <label className="seller-topbar-search">
      <Search size={16} aria-hidden="true" />
      <input ref={input} type="search" value={query} maxLength={100} placeholder="Tìm kiếm đơn hàng, sản phẩm, mã lô…"
        aria-label="Tìm kiếm trong cửa hàng" role="combobox" aria-autocomplete="list" aria-expanded={visible} aria-controls="seller-search-results"
        aria-activedescendant={visible && active >= 0 && items[active] ? `seller-search-result-${active}` : undefined}
        onChange={event => { setQuery(event.target.value); setOpen(true); setActive(-1); }} onFocus={() => setOpen(true)}
        onKeyDown={event => {
          if (event.key === "Escape") { setOpen(false); return; }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault(); setOpen(true);
            setActive(index => items.length ? (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length : -1);
          }
          if (event.key === "Enter" && items.length && visible) { event.preventDefault(); choose(items[active >= 0 ? active : 0]); }
        }} />
      {query && <button type="button" className="seller-search-clear" aria-label="Xóa từ khóa" onClick={() => { setQuery(""); input.current?.focus(); }}><X size={15} /></button>}
    </label>
    {visible && <div className="seller-search-dropdown">
      <p className="seller-search-caption">Kết quả trong cửa hàng đang chọn · tối đa 5 mỗi nhóm</p>
      <div id="seller-search-results" role="listbox" aria-label="Kết quả tìm kiếm" aria-busy={loading}>
        {loading ? <p className="seller-search-empty" role="status">Đang tìm kiếm…</p> : result.error ? <p className="seller-search-empty" role="alert">{result.error}</p> : !items.length ? <p className="seller-search-empty" role="status">Không tìm thấy đơn hàng, sản phẩm hoặc mã lô phù hợp.</p> : items.map((item, index) =>
          <button type="button" key={`${item.kind}-${item.id}`} id={`seller-search-result-${index}`} role="option" aria-selected={index === active}
            className="seller-search-result" onClick={() => choose(item)} onMouseEnter={() => setActive(index)}>
            <span className="seller-search-kind">{item.kind === "order" ? "Đơn hàng" : item.kind === "product" ? "Sản phẩm" : "Lô hàng"}</span>
            <span><strong>{str(item.title)}</strong><small>{str(item.subtitle)}</small></span>
          </button>)}
      </div>
    </div>}
  </div>;
}
