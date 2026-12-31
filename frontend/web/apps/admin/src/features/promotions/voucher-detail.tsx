import { PaginatedList } from "../../../../../packages/shared/paginated-list";
import { LoadingState } from "../review-ui";
import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { list, num, request, str, type Raw } from "@stillgood/shared/api";
import { PromoModal, StatusBadge } from "./promo-ui";
import {
  formatDateTime,
  formatVnd,
  friendlyError,
  type DisplayStatus,
} from "./voucher-utils";

// Everything an admin needs to judge one platform promotion: its terms, who pays, how it is being used and what it cost the platform.
export function VoucherDetail({
  v,
  onClose,
  onEdit,
}: {
  v: Raw;
  onClose: () => void;
  onEdit: () => void;
}) {
  const used = num(v.soLuongDaDung);
  const held = num(v.soLuongDangGiu);
  const total = v.soLuong != null ? num(v.soLuong) : null;
  const left =
    total == null
      ? "Không giới hạn"
      : `${Math.max(0, total - used - held).toLocaleString("vi-VN")} lượt`;
  const percent = v.loaiGiam === "PHAN_TRAM";
  const terms: [string, string][] = [
    ["Loại giảm", percent ? "Giảm theo phần trăm" : "Giảm số tiền cố định"],
    ["Mức giảm", percent ? `${num(v.giaTri)}%` : formatVnd(num(v.giaTri))],
    ...(percent
      ? ([
          [
            "Giảm tối đa",
            v.giamToiDa != null
              ? formatVnd(num(v.giamToiDa))
              : "Không giới hạn",
          ],
        ] as [string, string][])
      : []),
    [
      "Đơn tối thiểu",
      num(v.donToiThieu) > 0 ? formatVnd(num(v.donToiThieu)) : "Không yêu cầu",
    ],
    ["Mỗi khách hàng", `${num(v.moiNguoiToiDa)} lượt`],
    [
      "Thời gian",
      `${formatDateTime(str(v.hieuLucTu))} → ${formatDateTime(str(v.hieuLucDen))}`,
    ],
  ];
  // What the API itself reports for scope and funding (it enforces both): shown as read-only facts.
  const scope = str(v.phamVi) === "CUA_HANG" ? "Một cửa hàng" : "Toàn sàn";
  const funding =
    str(v.nguonTaiTro) === "SELLER"
      ? "Cửa hàng tài trợ"
      : str(v.nguonTaiTro) === "SHARED"
        ? "Sàn và cửa hàng cùng tài trợ"
        : "Sàn tài trợ 100%";
  const sellerShare = num(v.tyLeNguoiBanChiu);
  const funds: [string, string][] = [
    ["Phạm vi", scope],
    ["Nguồn tài trợ", funding],
    [
      "Người bán chịu",
      sellerShare > 0
        ? `${sellerShare}% chi phí khuyến mãi`
        : "Không chịu chi phí khuyến mãi",
    ],
  ];

  const [orders, setOrders] = useState<Raw[] | null>(null);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersError, setOrdersError] = useState("");
  useEffect(() => {
    let alive = true;
    // The orders that settled with this code: the platform's own subsidy lines, found through the promotion id.
    request(
      `/api/platform-ledger?maKhuyenMai=${num(v.maKhuyenMai)}&loaiBut=TAI_TRO_KHUYEN_MAI&pageSize=20`,
    )
      .then((r) => {
        if (!alive) return;
        const data = (r ?? {}) as Raw;
        setOrders(list(data.items));
        setOrdersTotal(num(data.total));
      })
      .catch(
        (e) =>
          alive &&
          setOrdersError(
            friendlyError(e, "Không tải được danh sách đơn đã dùng mã."),
          ),
      );
    return () => {
      alive = false;
    };
  }, [v.maKhuyenMai]);

  return (
    <PromoModal title={str(v.ma)} onClose={onClose}>
      <div className="promo-detail-head">
        <p className="promo-detail-name">
          {str(v.tenChuongTrinh) || "Chưa đặt tên chương trình"}
        </p>
        <StatusBadge status={str(v.trangThaiHienThi) as DisplayStatus} />
      </div>
      {str(v.moTa) && <p className="promo-detail-desc">{str(v.moTa)}</p>}

      <h3 className="promo-detail-title">Phạm vi & nguồn tài trợ</h3>
      <dl className="promo-detail">
        {funds.map(([k, val]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>

      <h3 className="promo-detail-title">Điều khoản</h3>
      <dl className="promo-detail">
        {terms.map(([k, val]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{val}</dd>
          </div>
        ))}
      </dl>

      <h3 className="promo-detail-title">Hiệu quả khuyến mãi</h3>
      <div className="promo-stats">
        <div>
          <span>Đã sử dụng</span>
          <b>{used.toLocaleString("vi-VN")}</b>
          <small>
            {num(v.soDonDaDung).toLocaleString("vi-VN")} đơn đã chốt
          </small>
        </div>
        <div>
          <span>Đang giữ</span>
          <b>{held.toLocaleString("vi-VN")}</b>
          <small>chờ thanh toán</small>
        </div>
        <div>
          <span>Còn lại</span>
          <b className="promo-stat-text">{left}</b>
        </div>
        <div className="promo-stat-wide">
          <span>Chi phí sàn còn lại</span>
          <b>{formatVnd(num(v.chiPhiSan))}</b>
          <small>Đã trừ khuyến mãi thu hồi khi hoàn tiền thành công.</small>
          {num(v.khuyenMaiSanThuHoi) > 0 && (
            <small>Đã thu hồi: {formatVnd(num(v.khuyenMaiSanThuHoi))}</small>
          )}
        </div>
      </div>

      <h3 className="promo-detail-title">Đơn đã sử dụng mã</h3>
      {ordersError ? (
        <p className="warning" role="alert">
          {ordersError}
        </p>
      ) : orders === null ? (
        <LoadingState variant="table" />
      ) : orders.length === 0 ? (
        <p className="promo-muted">Chưa có đơn nào đã chốt với mã này.</p>
      ) : (
        <>
          <table className="promo-orders">
            <thead>
              <tr>
                <th scope="col">Đơn</th>
                <th scope="col">Cửa hàng</th>
                <th scope="col">Thời gian</th>
                <th scope="col">Sàn tài trợ</th>
              </tr>
            </thead>
            <tbody>
              {(<PaginatedList items={orders} table>{(pageItems) => pageItems.map((o) => (
                <tr key={num(o.maButToan)}>
                  <td>#{num(o.maDonHang)}</td>
                  <td>{str(o.tenCuaHang) || "—"}</td>
                  <td>{formatDateTime(str(o.thoiGian))}</td>
                  <td>{formatVnd(Math.abs(num(o.soTien)))}</td>
                </tr>
              ))}</PaginatedList>)}
            </tbody>
          </table>
          {ordersTotal > orders.length && (
            <p className="promo-muted promo-small">
              Hiển thị {orders.length} / {ordersTotal} đơn gần nhất.
            </p>
          )}
        </>
      )}
      <p className="promo-muted promo-small">
        Danh sách đơn đang giữ chỗ (chờ thanh toán) chưa có trong hệ thống nên
        không hiển thị.
      </p>

      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onClose}>
          Đóng
        </button>
        <button type="button" className="primary" onClick={onEdit}>
          <Pencil size={15} aria-hidden /> Chỉnh sửa
        </button>
      </div>
    </PromoModal>
  );
}
