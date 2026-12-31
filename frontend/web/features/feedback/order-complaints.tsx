"use client";
import { useEffect, useState } from "react";
import { label, list, num, request, str, type Raw } from "../../lib/api";
import { complaintHint, complaintTypes, formatDateTime } from "./feedback-api";

// The complaints that belong to one order, shown on the order page so they are found where the buyer or seller
// already is. `onOpen` takes the person to that complaint.
export function OrderComplaints({
  orderId,
  items,
  role,
  onOpen,
}: {
  orderId: number;
  items: Raw[];
  role: string;
  onOpen: (complaintId: number) => void;
}) {
  const [rows, setRows] = useState<Raw[]>([]);
  useEffect(() => {
    let active = true;
    request("/api/complaints")
      .then((result) => {
        if (active) setRows(list(result).filter((c) => num(c.maDonHang) === orderId));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [orderId]);
  if (rows.length === 0) return null;
  const productOf = (lineId: number) =>
    str(items.find((x) => num(x.maChiTietDonHang) === lineId)?.tenSanPhamSnapshot);
  return (
    <div className="panel order-complaints">
      <h3 className="order-section-title">Yêu cầu đổi/hoàn và khiếu nại về đơn này</h3>
      <ul className="oc-list">
        {rows.map((c) => {
          const hint = complaintHint(c, role);
          return (
            <li key={num(c.maKhieuNai)}>
              <button type="button" className="oc-row" onClick={() => onOpen(num(c.maKhieuNai))}>
                <span className="oc-main">
                  <b>
                    #{num(c.maKhieuNai)} · {str(c.tieuDe)}
                  </b>
                  <span className="oc-product">{productOf(num(c.maChiTietDonHang))}</span>
                  <small className="oc-meta">
                    <span>{complaintTypes[str(c.loaiKhieuNai)]}</span>
                    <span>Gửi lúc {formatDateTime(c.ngayTao)}</span>
                  </small>
                  {hint && <em className="complaint-hint">{hint}</em>}
                </span>
                <span className="oc-side">
                  <span className="oc-status">
                    {label[str(c.trangThai)] || str(c.trangThai)}
                  </span>
                  <span className="oc-go">Xem chi tiết →</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
