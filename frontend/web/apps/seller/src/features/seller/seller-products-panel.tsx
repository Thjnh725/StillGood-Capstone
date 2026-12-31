"use client";
import { useEffect, useState } from "react";
import {
  Package,
  PackagePlus,
  Pencil,
  Plus,
  Power,
  Layers,
  Milk,
  Beef,
  Carrot,
  Candy,
  Fish,
  BarChart3,
  Search,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { Pagination } from "../../components/ui/pagination";
import { apiTime, money, num, raw, send, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";

function categoryIcon(name: string) {
  if (/sữa/i.test(name)) return Milk;
  if (/thịt/i.test(name)) return Beef;
  if (/cá|hải sản|tươi sống/i.test(name)) return Fish;
  if (/rau|củ|quả/i.test(name)) return Carrot;
  if (/bánh|kẹo/i.test(name)) return Candy;
  return Package;
}

export function SellerProductsPanel() {
  const {
    busy,
    perform,
    refreshPrivate,
    sellerStore,
    sellerStores,
    setModal,
    sellerProducts,
    sellerProductTotal,
    sellerProductPage,
    setSellerProductPage,
    categoryRows,
    setLotProductFilter,
    setSellerTab,
    setEditingProductId,
    setNewLotProductId,
    productCategoryFilter,
    setProductCategoryFilter,
    lots,
  } = useMarketplace();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "ACTIVE" | "INACTIVE">("all");
  const [categoryFilter, setCategoryFilter] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const storeLocked = sellerStores.find(store => store.id === sellerStore)?.locked === true;

  // Consumed once: the overview "category performance" drawer sets this to
  // jump here pre-filtered to a category, then we clear it so a later manual
  // tab switch doesn't keep re-forcing the same filter.
  useEffect(() => {
    if (productCategoryFilter != null) {
      setCategoryFilter(productCategoryFilter);
      setProductCategoryFilter(null);
    }
  }, [productCategoryFilter, setProductCategoryFilter]);

  // Reset to first page whenever filter or store changes
  useEffect(() => {
    setPage(1);
  }, [query, filter, categoryFilter, pageSize, sellerStore]);

  const storeProducts = sellerProducts.filter(
    (p) => num(p.maCuaHang) === sellerStore,
  );
  const usedCategories = categoryRows.filter((c) =>
    storeProducts.some((p) => num(p.maDanhMuc) === num(c.maDanhMuc)),
  );
  const products = storeProducts.filter(
    (p) =>
      (filter === "all" ||
        (p.trangThai === "ACTIVE") === (filter === "ACTIVE")) &&
      (categoryFilter == null || num(p.maDanhMuc) === categoryFilter) &&
      str(p.tenSanPham).toLowerCase().includes(query.trim().toLowerCase()),
  );

  const totalItems = products.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);

  const pagedProducts = products.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  const handlePageChange = (newPage: number) => {
    const target = Math.min(Math.max(1, newPage), totalPages);
    setPage(target);
    const toolbar = document.querySelector(".seller-product-toolbar");
    if (toolbar) {
      toolbar.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };
  return (
    <>
      {storeLocked && <p className="warning" role="status">Cửa hàng đang bị áp dụng chế tài khóa, chưa thể thêm sản phẩm mới. Vui lòng chờ cửa hàng được mở khóa.</p>}
      <section
        className="seller-product-toolbar"
        aria-label="Công cụ quản lý sản phẩm"
      >
        <div className="product-toolbar-main">
          <label className="search-box">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">Tìm kiếm sản phẩm</span>
            <input
              type="search"
              placeholder="Tìm kiếm sản phẩm…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <span className="product-total">
            <BarChart3 size={16} aria-hidden="true" /> Tổng:{" "}
            <b>
              {products.length !== storeProducts.length
                ? `${products.length} / ${storeProducts.length}`
                : storeProducts.length}
            </b>{" "}
            sản phẩm
          </span>
          <button
            className="primary"
            disabled={busy || storeLocked}
            onClick={() => {
              setEditingProductId(0);
              setModal("product");
            }}
          >
            <Plus size={18} /> Thêm sản phẩm
          </button>
        </div>
        <div className="product-toolbar-secondary">
          <label className="product-status-filter">
            Trạng thái
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
            >
              <option value="all">Tất cả</option>
              <option value="ACTIVE">Đang bán</option>
              <option value="INACTIVE">Tạm ngừng</option>
            </select>
          </label>
          <div
            className="product-category-chips"
            role="group"
            aria-label="Lọc danh mục"
          >
            <button
              className={categoryFilter == null ? "chip selected" : "chip"}
              aria-pressed={categoryFilter == null}
              onClick={() => setCategoryFilter(null)}
            >
              <Layers size={15} aria-hidden="true" /> Tất cả danh mục
            </button>
            {usedCategories.map((c) => {
              const Icon = categoryIcon(str(c.tenDanhMuc));
              return (
                <button
                  key={num(c.maDanhMuc)}
                  className={
                    categoryFilter === num(c.maDanhMuc)
                      ? "chip selected"
                      : "chip"
                  }
                  aria-pressed={categoryFilter === num(c.maDanhMuc)}
                  onClick={() => setCategoryFilter(num(c.maDanhMuc))}
                >
                  <Icon size={15} aria-hidden="true" />
                  {str(c.tenDanhMuc)}
                </button>
              );
            })}
          </div>
        </div>
      </section>
      <div className="product-grid seller-products-grid">
        {pagedProducts.map((p) => {
          const activeLots = lots.filter(
            (lot) =>
              num(lot.maSanPham) === num(p.maSanPham) &&
              lot.trangThai === "ACTIVE" &&
              apiTime(str(lot.hanSuDung)) > Date.now(),
          );
          const stock = activeLots.reduce(
            (sum, lot) => sum + Math.max(0, num(lot.soLuongTon)),
            0,
          );
          const activeLotsCount = activeLots.length;
          const bestPrice = activeLots.reduce<number | null>((minimum, lot) => {
            const price = num(raw(lot.price).giaBan);
            return price > 0 && (minimum === null || price < minimum)
              ? price
              : minimum;
          }, null);
          return (
            <div className="product-card" key={num(p.maSanPham)}>
              <div className="product-card-image">
                <Photo src={str(p.hinhAnh)} alt={str(p.tenSanPham)} />
                {p.trangThai !== "ACTIVE" && (
                  <span className="product-card-flag">Tạm ngưng</span>
                )}
                {
                  <span className="product-card-badge">
                    {activeLotsCount} lô khả dụng
                  </span>
                }
              </div>
              <div className="product-card-body">
                <span className="product-card-category">
                  {str(
                    categoryRows.find(
                      (c) => num(c.maDanhMuc) === num(p.maDanhMuc),
                    )?.tenDanhMuc,
                  ) || "Chưa phân loại"}
                </span>
                <b className="product-card-name">{str(p.tenSanPham)}</b>
                <small className="table-subtext">
                  Kinh doanh:{" "}
                  {p.trangThai === "ACTIVE" ? "Đang bán" : "Tạm ngừng"}
                </small>
                <div className="product-card-prices">
                  <span>Giá gốc:</span>
                  <b>{money(num(p.giaGoc))}</b>
                </div>
                {bestPrice !== null && (
                  <div className="product-card-prices">
                    <span>Đang bán từ:</span>
                    <b>{money(bestPrice)}</b>
                  </div>
                )}
                <span
                  className={`product-card-stock ${stock === 0 ? "out" : stock <= 5 ? "low" : ""}`}
                >
                  <Package size={14} />
                  {stock === 0
                    ? "Tồn khả dụng: 0"
                    : stock <= 5
                      ? `Tồn khả dụng thấp: ${stock} ${str(p.donViTinh)}`
                      : `Tồn khả dụng: ${stock} ${str(p.donViTinh)}`}
                </span>
                <div className="product-card-actions">
                  <button
                    className="text-button"
                    onClick={() => {
                      setLotProductFilter(p);
                      setSellerTab("lots");
                    }}
                  >
                    <Package size={14} /> Xem lô hàng
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      setEditingProductId(num(p.maSanPham));
                      setModal("product");
                    }}
                  >
                    <Pencil size={14} />
                    Sửa
                  </button>
                  <button
                    className="text-button"
                    onClick={() => {
                      setNewLotProductId(num(p.maSanPham));
                      setModal("lot");
                    }}
                  >
                    <PackagePlus size={14} />
                    Nhập lô
                  </button>
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() =>
                      perform(async () => {
                        await send(
                          `/api/products/${num(p.maSanPham)}/status`,
                          "PATCH",
                          {
                            trangThai:
                              p.trangThai === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                          },
                        );
                        await refreshPrivate();
                      })
                    }
                  >
                    <Power size={14} />
                    {p.trangThai === "ACTIVE" ? "Tạm ngưng" : "Mở bán"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {!products.length && (
        <Empty
          title={
            storeProducts.length
              ? "Không có sản phẩm phù hợp"
              : "Chưa có sản phẩm"
          }
          detail={
            storeProducts.length
              ? "Thử đổi từ khóa hoặc bộ lọc."
              : "Thêm sản phẩm, rồi nhập lô hàng để bắt đầu bán."
          }
        />
      )}
      <Pagination
        currentPage={currentPage}
        totalItems={totalItems}
        pageSize={pageSize}
        pageSizeOptions={[10, 20, 50]}
        onPageChange={handlePageChange}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setPage(1);
        }}
        unit="sản phẩm"
        disabled={busy}
      />
    </>
  );
}
