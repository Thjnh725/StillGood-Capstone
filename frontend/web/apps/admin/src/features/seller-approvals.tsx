import { PaginatedList } from "../../../../packages/shared/paginated-list";
import { PrivateMedia } from "../../../../packages/shared/private-media";
import { useEffect, useState, type FormEvent } from "react";
import {
  RefreshCw,
  UserCheck,
  Clock,
  Users,
  AlertCircle,
  XCircle,
  UserRound,
  Store,
} from "lucide-react";
import { list, num, request, send, str, type Raw } from "@stillgood/shared/api";
import {
  DecisionForm,
  EmptyState,
  KeyValues,
  LoadingState,
  StatusBadge,
} from "./review-ui";

import "./seller-approvals.css";

const statusTabs = [
  { id: "ALL", label: "Hồ sơ cần xử lý", icon: Users },
  { id: "PENDING", label: "Chờ xét duyệt", icon: Clock },
  { id: "REQUIRES_UPDATE", label: "Cần bổ sung", icon: AlertCircle },
  { id: "REJECTED", label: "Đã từ chối", icon: XCircle },
] as const;

export function SellerApprovals() {
  const [selectedStatus, setSelectedStatus] = useState("ALL");
  const [rows, setRows] = useState<Raw[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    request("/api/admin/sellers")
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
      await send(`/api/admin/sellers/${id}/approval`, "PATCH", {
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
  const shownRows = rows.filter(
    (row) =>
      selectedStatus === "ALL" ||
      str(row.trangThaiXetDuyet) === selectedStatus ||
      list(row.stores).some(
        (shop) => str(shop.trangThaiXetDuyet) === selectedStatus,
      ),
  );
  return (
    <section className="review-section seller-review-section">
      <div className="review-head">
        <div>
          <h2>
            <UserCheck size={22} /> Xét duyệt Kênh người bán
          </h2>
          <p className="small">
            Xét duyệt chung hồ sơ người bán và cửa hàng. Một quyết định áp dụng
            cho người bán và các cửa hàng trong hồ sơ.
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
      <div
        className="seller-review-tabs"
        role="tablist"
        aria-label="Lọc trạng thái hồ sơ"
      >
        {statusTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={selectedStatus === tab.id}
            className={`seller-review-tab ${selectedStatus === tab.id ? "active" : ""}`}
            onClick={() => setSelectedStatus(tab.id)}
          >
            <tab.icon size={16} />
            <span>{tab.label}</span>
            <span className="seller-review-tab-badge">
              {tab.id === "ALL"
                ? rows.length
                : rows.filter(
                    (row) =>
                      str(row.trangThaiXetDuyet) === tab.id ||
                      list(row.stores).some(
                        (shop) => str(shop.trangThaiXetDuyet) === tab.id,
                      ),
                  ).length}
            </span>
          </button>
        ))}
      </div>
      {loading ? (
        <LoadingState />
      ) : !rows.length && !error ? (
        <EmptyState
          title="Không có hồ sơ chờ xử lý"
          detail="Mọi hồ sơ người bán đã được xét duyệt."
        />
      ) : null}
      <div className="seller-review-list">
        {(<PaginatedList items={shownRows}>{(pageItems) => pageItems.map((s) => (
          <article className="seller-review-card" key={num(s.maNguoiBan)}>
            <div className="seller-review-heading">
              <div>
                <span className="seller-review-number">
                  Hồ sơ #{num(s.maNguoiBan)}
                </span>
                <h3>{str(s.hoVaTen) || str(s.taiKhoan)}</h3>
              </div>
              <StatusBadge value={str(s.trangThaiXetDuyet)} />
            </div>
            <div className="seller-review-columns">
              <section className="seller-review-block">
                <h4>
                  <UserRound size={18} /> Định danh người bán
                </h4>
                <KeyValues
                  items={[
                    ["Tài khoản", str(s.taiKhoan)],
                    ["Email", str(s.email)],
                    ["Số điện thoại", str(s.sdt)],
                    ["CCCD", str(s.cccd)],
                  ]}
                />
                <div className="seller-review-documents">
                  <div className="seller-review-document">
                    {s.anhCCCDMatTruoc ? (
                      <PrivateMedia
                        src={str(s.anhCCCDMatTruoc)}
                        alt="CCCD mặt trước"
                      />
                    ) : (
                      <p className="seller-review-missing">Chưa có ảnh</p>
                    )}
                    <span>CCCD mặt trước</span>
                  </div>
                  <div className="seller-review-document">
                    {s.anhCCCDMatSau ? (
                      <PrivateMedia
                        src={str(s.anhCCCDMatSau)}
                        alt="CCCD mặt sau"
                      />
                    ) : (
                      <p className="seller-review-missing">Chưa có ảnh</p>
                    )}
                    <span>CCCD mặt sau</span>
                  </div>
                </div>
                <p className="small">Bấm vào ảnh để mở tài liệu đầy đủ.</p>
              </section>
              <section className="seller-review-block">
                <h4>
                  <Store size={18} /> Thông tin cửa hàng
                </h4>
                {!list(s.stores).length && (
                  <p className="seller-review-missing">
                    Chưa có hồ sơ cửa hàng. Yêu cầu bổ sung trước khi phê duyệt.
                  </p>
                )}
                {list(s.stores).map((shop) => (
                  <div className="seller-review-shop" key={num(shop.maCuaHang)}>
                    <h5>{str(shop.tenCuaHang)}</h5>
                    <StatusBadge value={str(shop.trangThaiXetDuyet)} />
                    <KeyValues
                      items={[
                        ["Địa chỉ", str(shop.diaChi)],
                        ["Mã số thuế", str(shop.maSoThue)],
                      ]}
                    />
                    <div className="seller-review-documents seller-review-documents--single">
                      <div className="seller-review-document">
                        {shop.hinhAnhGiayPhep ? (
                          <PrivateMedia
                            src={str(shop.hinhAnhGiayPhep)}
                            alt="Giấy phép kinh doanh"
                          />
                        ) : (
                          <p className="seller-review-missing">Chưa có ảnh</p>
                        )}
                        <span>Giấy phép kinh doanh</span>
                      </div>
                    </div>
                  </div>
                ))}
              </section>
            </div>
            {!!s.lyDoTuChoi && (
              <div className="seller-review-reason">
                <b>Lý do lần xét duyệt trước</b>
                <p>{str(s.lyDoTuChoi)}</p>
              </div>
            )}
            <div className="seller-review-decision">
              <h4>Quyết định chung cho người bán và cửa hàng</h4>
              <DecisionForm
                busy={busy}
                onSubmit={(e) => decide(e, num(s.maNguoiBan))}
              />
            </div>
          </article>
        ))}</PaginatedList>)}
      </div>
      {!loading && rows.length > 0 && !shownRows.length && (
        <EmptyState
          title="Không có hồ sơ phù hợp"
          detail="Chọn trạng thái khác để xem các hồ sơ đã tải."
        />
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
