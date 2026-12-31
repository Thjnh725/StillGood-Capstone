"use client";
import { Pencil } from "lucide-react";
import { Modal } from "../../components/ui/modal";
import { voucherExpiryLabel } from "../../../../../lib/voucher-expiry";
import { num, str, type Raw } from "../../lib/api";
import { StatusBadge } from "./promo-ui";
import { formatDateTime, formatVnd, type DisplayStatus } from "./voucher-utils";

// Everything a seller needs to judge one promotion: its terms, how it is being used, and what it has cost the shop.
export function VoucherDetail({ v, onClose, onEdit }: { v: Raw; onClose: () => void; onEdit: () => void }) {
  const used = num(v.soLuongDaDung);
  const held = num(v.soLuongDangGiu);
  const total = v.soLuong != null ? num(v.soLuong) : null;
  const left = total == null ? "Không giới hạn" : `${Math.max(0, total - used - held).toLocaleString("vi-VN")} lượt`;
  const percent = v.loaiGiam === "PHAN_TRAM";
  const terms: [string, string][] = [
    ["Sản phẩm áp dụng", voucherExpiryLabel(v.nhomHanSuDung)],
    ["Loại giảm", percent ? "Giảm theo phần trăm" : "Giảm số tiền cố định"],
    ["Mức giảm", percent ? `${num(v.giaTri)}%` : formatVnd(num(v.giaTri))],
    ...(percent ? ([["Giảm tối đa", v.giamToiDa != null ? formatVnd(num(v.giamToiDa)) : "Không giới hạn"]] as [string, string][]) : []),
    ["Đơn tối thiểu", num(v.donToiThieu) > 0 ? formatVnd(num(v.donToiThieu)) : "Không yêu cầu"],
    ["Mỗi khách hàng", `${num(v.moiNguoiToiDa)} lượt`],
    ["Thời gian", `${formatDateTime(str(v.hieuLucTu))} → ${formatDateTime(str(v.hieuLucDen))}`],
    ["Nguồn tài trợ", "Cửa hàng"],
  ];
  return (
    <Modal title={str(v.ma)} onClose={onClose}>
      <div className="promo-detail-head">
        <p className="promo-detail-name">{str(v.tenChuongTrinh) || "Chưa đặt tên chương trình"}</p>
        <StatusBadge status={str(v.trangThaiHienThi) as DisplayStatus} />
      </div>
      {str(v.moTa) && <p className="promo-detail-desc">{str(v.moTa)}</p>}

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
          <small>{num(v.soDonDaDung).toLocaleString("vi-VN")} đơn</small>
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
          <span>Shop đã tài trợ</span>
          <b>{formatVnd(num(v.chiPhiCuaHang))}</b>
          <small>Chỉ tính các đơn đã chốt; khấu trừ khi đối soát doanh thu.</small>
        </div>
      </div>

      <div className="dialog-actions">
        <button type="button" className="secondary" onClick={onClose}>
          Đóng
        </button>
        <button type="button" className="primary" onClick={onEdit}>
          <Pencil size={15} aria-hidden /> Chỉnh sửa
        </button>
      </div>
    </Modal>
  );
}

