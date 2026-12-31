import { useEffect, useState } from "react";
import { formatApiDateTime, list, money, num, request, str, type Raw } from "../../lib/api";
import "./lot-price-history.css";

const changeLabels: Record<string, string> = {
  AUTO: "Giá tự động ban đầu",
  MANUAL_PRICE: "Đặt giá cố định",
  MANUAL_PERCENT: "Điều chỉnh phần trăm giảm",
  RESTORE_AUTO: "Bật lại giá tự động",
};

export function LotPriceHistory({ lotId }: { lotId: number }) {
  const [rows, setRows] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(false);
    request(`/api/lots/${lotId}/price-history`)
      .then((data) => { if (active) setRows(list(data)); })
      .catch(() => { if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [lotId, attempt]);
  return (
    <details className="lot-price-history">
      <summary>Lịch sử điều chỉnh giá</summary>
      {loading ? <p role="status">Đang tải lịch sử…</p> : error ? (
        <div role="alert">
          <p>Không tải được lịch sử điều chỉnh giá.</p>
          <button type="button" className="secondary" onClick={() => setAttempt((n) => n + 1)}>Thử lại</button>
        </div>
      ) : rows.length === 0 ? <p>Chưa có lịch sử điều chỉnh giá.</p> : (
        <>
          <p className="small">Các lần thay đổi gần nhất, mới nhất ở trên (tối đa 200 lần).</p>
          <ol>
            {rows.map((row, index) => {
              const previous = rows[index + 1];
              const reason = str(row.lyDo);
              return (
                <li key={num(row.maLichSuGia)}>
                  <div className="lph-heading">
                    <b>{changeLabels[str(row.loaiThayDoi)] || "Điều chỉnh giá"}</b>
                    <time>{formatApiDateTime(row.thoiDiemBatDau)}</time>
                  </div>
                  <div className="lph-price">
                    {previous && <span>{money(num(previous.donGiaSauGiam))} → </span>}
                    <strong>{money(num(row.donGiaSauGiam))}</strong>
                    {!row.thoiDiemKetThuc && <span className="lph-current">Đang áp dụng</span>}
                  </div>
                  <p className="lph-reason">Lý do: {reason === "Initial lot price" ? "Thiết lập giá khi tạo lô hàng" : reason || "Không ghi lý do"}</p>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </details>
  );
}
