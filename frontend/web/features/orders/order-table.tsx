"use client";
import { PaginatedList } from "../../packages/shared/paginated-list";
import { ListSkeleton } from "../../components/ui/skeleton";
import { Store as StoreIcon } from "lucide-react";
import Link from "next/link";
import { Empty } from "../../components/ui/empty";
import { Photo } from "../../components/ui/photo";
import { Status } from "../../components/ui/status";
import { money, num, str, formatApiDate } from "../../lib/api";
import { OrderFeedback } from "../feedback/order-feedback";
import { useMarketplace } from "../shared/marketplace-provider";
import { buyerMayAskToCancel } from "./cancel-rules";


export function OrderTable() {
  const {
    orders,
    ordersState,
    session,
    seller,
    setPendingCancel,
    busy,
    perform,
    refreshPrivate,
  } = useMarketplace();
  if (session && ["Staff", "Admin"].includes(session.role))
    return (
      <Empty
        title="Quản lý hỗ trợ"
        detail="Vui lòng sử dụng trang Hỗ trợ để xử lý khiếu nại của khách hàng."
      />
    );
  if (ordersState.token !== session?.accessToken || ordersState.loading)
    return <ListSkeleton rows={4} label="Đang tải đơn hàng" />;
  if (ordersState.error)
    return (
      <Empty title="Không tải được đơn hàng" detail={ordersState.error}>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => perform(refreshPrivate)}
        >
          Thử lại
        </button>
      </Empty>
    );
  if (!orders.length)
    return (
      <Empty
        title="Chưa có đơn hàng"
        detail="Đơn hàng của bạn sẽ xuất hiện tại đây."
      />
    );
  return (
    <div className="orders-list">
      {(<PaginatedList items={orders}>{(pageItems) => pageItems.map((o) => {
        const status = str(o.trangThaiDonHang);
        const canReview =
          !seller && status === "COMPLETED" && num(o.previewItemId) > 0;
        const canCancel =
          !seller && buyerMayAskToCancel(status, str(o.trangThaiThanhToan));
        return (
          <div className="order-card" key={num(o.maDonHang)}>
            <div className="order-card-head">
              <span className="order-card-store">
                <StoreIcon size={14} />
                {str(o.storeName) || "Cửa hàng"}
              </span>
              <Status value={status} />
            </div>
            <Link
              href={`/don-hang/${num(o.maDonHang)}`}
              className="order-card-body"
            >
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
            </Link>
            <div className="order-card-summary">
              <span>Thành tiền:</span>
              <strong>{money(num(o.tongTien))}</strong>
            </div>
            {(canReview || canCancel) && (
              <div className="order-card-foot">
                {canReview && (
                  <OrderFeedback
                    orderId={num(o.maDonHang)}
                    itemId={num(o.previewItemId)}
                    reviewed={o.previewDaDanhGia === true}
                    complaintPending={
                      o.previewDaCoKhieuNai === true ||
                      o.previewCoKhieuNaiDangXuLy === true
                    }
                  />
                )}
                {canCancel && (
                  <button
                    className="secondary danger"
                    disabled={busy}
                    onClick={() => setPendingCancel(num(o.maDonHang))}
                  >
                    Hủy đơn hàng
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}</PaginatedList>)}
    </div>
  );
}
