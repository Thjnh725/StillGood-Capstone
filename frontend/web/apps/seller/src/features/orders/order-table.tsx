"use client";
import { useState, useEffect, type KeyboardEvent } from "react";
import { ArrowUpRight, Search, Store as StoreIcon } from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { Status } from "../../components/ui/status";
import { Pagination } from "../../components/ui/pagination";
import { money, num, str, formatApiDate } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { useSellerOrders } from "./use-seller-orders";

const receiveGroups = [
  ["ALL", "Tất cả"],
  ["STORE_PICKUP", "Tại cửa hàng"],
  ["DELIVERY", "Giao tận nơi"],
] as const;

export function OrderTable() {
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [receiveFilter, setReceiveFilter] = useState<(typeof receiveGroups)[number][0]>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const {
    orders: orderRevision,
    sellerStore,
    session,
    viewOrder,
    busy,
    perform,
    refreshPrivate,
  } = useMarketplace();
  const needle = query.trim().toLowerCase();
  const result = useSellerOrders(session, sellerStore, filter, receiveFilter, needle, page, pageSize, orderRevision);
  const orders = result.orders;
  useEffect(() => {
    setPage(1);
  }, [filter, needle, receiveFilter]);

  if (session && ["Staff", "Admin"].includes(session.role))
    return (
      <Empty
        title="Quản lý hỗ trợ"
        detail="Vui lòng sử dụng trang Hỗ trợ để xử lý khiếu nại của khách hàng."
      />
    );
  const groups = [
    ["all", "Tất cả"],
    ["pending", "Chờ xử lý"],
    ["active", "Đang xử lý"],
    ["done", "Hoàn thành"],
    ["cancelled", "Đã hủy"],
    ["returned", "Hoàn hàng"],
  ] as const;
  const currentPage = result.page;
  const pagedOrders = orders;
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? groups.length - 1
          : (index + step + groups.length) % groups.length;
    setFilter(groups[next][0]);
    document.getElementById(`order-tab-${groups[next][0]}`)?.focus();
  };
  return (
    <>
      <div className="orders-toolbar">
        <div
          className="order-tabs"
          role="tablist"
          aria-label="Trạng thái đơn hàng"
        >
          {groups.map(([id, text], i) => (
            <button
              key={id}
              id={`order-tab-${id}`}
              role="tab"
              type="button"
              aria-selected={filter === id}
              aria-controls="orders-panel"
              tabIndex={filter === id ? 0 : -1}
              className={filter === id ? "order-tab selected" : "order-tab"}
              onClick={() => setFilter(id)}
              onKeyDown={(e) => onTabKey(e, i)}
            >
              {text}
              <span className="order-tab-count">
                {result.loading ? "…" : num(result.counts[id])}
              </span>
            </button>
          ))}
        </div>
        <div className="orders-tools">
          <label className="orders-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mã đơn, người nhận…"
              aria-label="Tìm đơn hàng theo mã đơn, người nhận hoặc sản phẩm"
            />
          </label>
          <div
            className="segmented"
            role="group"
            aria-label="Lọc theo hình thức nhận hàng"
          >
            {receiveGroups.map(([id, text]) => (
              <button
                key={id}
                type="button"
                className={receiveFilter === id ? "segment selected" : "segment"}
                aria-pressed={receiveFilter === id}
                onClick={() => setReceiveFilter(id)}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div id="orders-panel" role="tabpanel" aria-labelledby={`order-tab-${filter}`}>
      {result.loading && <p className="list-empty" role="status">Đang tải đơn hàng…</p>}
      {result.error && <Empty title="Không tải được đơn hàng" detail={result.error}>
        <button className="secondary" disabled={busy} onClick={() => perform(refreshPrivate)}>Thử lại</button>
      </Empty>}
      {!result.loading && !result.error && !result.total && (
        <p className="list-empty">
          {needle || receiveFilter !== "ALL"
            ? "Không có đơn nào khớp bộ lọc. Thử bỏ bớt điều kiện lọc."
            : "Không có đơn hàng trong mục này."}
        </p>
      )}
      <div className="orders-list">
        {pagedOrders.map((o) => (
          <div className="order-card" key={num(o.maDonHang)}>
            <div className="order-card-head">
              <span className="order-card-head-left">
                <span className="order-card-store">
                  <StoreIcon size={14} />
                  {str(o.storeName) || "Cửa hàng"}
                </span>
                <span className="order-card-receive">
                  {str(o.loaiNhanHang) === "STORE_PICKUP"
                    ? "Tại cửa hàng"
                    : "Giao tận nơi"}
                </span>
              </span>
              <Status value={str(o.trangThaiDonHang)} />
            </div>
            <div className="order-card-body">
              <Photo src={str(o.previewImage)} alt={str(o.previewName)} />
              <div className="order-card-info">
                <b>{str(o.previewName)}</b>
                {num(o.itemCount) > 1 && (
                  <span>và {num(o.itemCount) - 1} sản phẩm khác</span>
                )}
                <span>
                  Đơn #{str(o.maDonHang)} ·{" "}
                  {formatApiDate(o.ngayDatHang)} ·
                  Người nhận: {str(o.tenNguoiNhan)}
                </span>
              </div>
            </div>
            <div className="order-card-summary">
              <span>Thành tiền:</span>
              <strong>{money(num(o.tongTien))}</strong>
            </div>
            <div className="order-card-foot">
              <button
                className="text-button"
                disabled={busy}
                onClick={() => viewOrder(num(o.maDonHang))}
              >
                Chi tiết <ArrowUpRight size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
      {result.total > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={result.total}
          pageSize={pageSize}
          pageSizeOptions={[10, 20, 50]}
          onPageChange={setPage}
          onPageSizeChange={(newSize) => {
            setPageSize(newSize);
            setPage(1);
          }}
          unit="đơn hàng"
          disabled={busy}
        />
      )}
      </div>
    </>
  );
}
