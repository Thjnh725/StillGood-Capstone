import { PaginatedList } from "../../../../packages/shared/paginated-list";
import { PrivateMedia } from "../../../../packages/shared/private-media";
import { useEffect, useState, type FormEvent } from "react";
import { RefreshCw } from "lucide-react";
import { list, num, request, send, str, type Raw } from "@stillgood/shared/api";
import {
  DecisionForm,
  EmptyState,
  KeyValues,
  LoadingState,
  StatusBadge,
} from "./review-ui";

export function StoreApprovals() {
  const [rows, setRows] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    request("/api/admin/stores")
      .then((result) => {
        if (active) {
          setRows(list(result));
          setError("");
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Không tải được danh sách.",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [version]);
  async function decide(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const decision = str(form.get("decision"));
    const reason = str(form.get("reason")).trim();
    if (decision !== "APPROVED" && !reason) {
      setError("Vui lòng nhập lý do khi từ chối hoặc yêu cầu bổ sung.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await send(`/api/admin/stores/${id}/approval`, "PATCH", {
        trangThai: decision,
        lyDo: decision === "APPROVED" ? null : reason,
      });
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xử lý được yêu cầu.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel feedback-section">
      <div className="panel-head">
        <div>
          <h2>Đăng ký mở cửa hàng</h2>
          <p className="small">
            Quyết định tại đây áp dụng chung cho người bán đứng tên và các cửa
            hàng trong hồ sơ. Kiểm tra CCCD và giấy phép kinh doanh trước khi
            phê duyệt.
          </p>
        </div>
        <button
          className="secondary"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setVersion((v) => v + 1);
          }}
        >
          <RefreshCw size={16} className={loading ? "spin" : undefined} />
          Làm mới
        </button>
      </div>
      {loading ? (
        <LoadingState />
      ) : !rows.length && !error ? (
        <EmptyState
          title="Không có cửa hàng chờ duyệt"
          detail="Mọi đăng ký mở cửa hàng đã được xử lý."
        />
      ) : null}
      {(<PaginatedList items={rows}>{(pageItems) => pageItems.map((s) => (
        <article className="feedback-card" key={num(s.maCuaHang)}>
          <div className="feedback-card-head">
            <h3>{str(s.tenCuaHang)}</h3>
            <StatusBadge value={str(s.trangThaiXetDuyet)} />
          </div>
          <KeyValues
            items={[
              ["Địa chỉ", str(s.diaChi)],
              ["Mã số thuế", str(s.maSoThue)],
            ]}
          />
          {!!s.moTa && <p className="feedback-content">{str(s.moTa)}</p>}
          <div className="feedback-images">
            {!!s.hinhAnhGiayPhep && (
              <PrivateMedia
                src={str(s.hinhAnhGiayPhep)}
                alt="Giấy phép kinh doanh"
              />
            )}
          </div>
          {!!s.lyDoTuChoi && (
            <p className="reason-note">Lý do: {str(s.lyDoTuChoi)}</p>
          )}
          <DecisionForm
            busy={busy}
            onSubmit={(e) => decide(e, num(s.maCuaHang))}
          />
        </article>
      ))}</PaginatedList>)}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
