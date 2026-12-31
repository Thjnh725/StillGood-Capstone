import { PrivateMedia } from "../../../../../packages/shared/private-media";
import { useEffect, useState, type FormEvent } from "react";
import {
  list,
  num,
  raw,
  request,
  send,
  str,
  uploadImage,
  type Raw,
} from "@stillgood/shared/api";
import { validateEvidence } from "./evidence-validation";

import { refundSteps, walletRefundSteps } from "./feedback-api";

// A complaint refund is paid into the buyer's StillGood wallet: staff confirm it and the system credits the wallet at once.
// Only a refund opened under the older flow ("BANK") is a transfer made outside the website that first waits for bank details.
const walletStatusLabel: Record<string, string> = {
  PENDING: "Chờ hoàn vào Ví StillGood",
  SUCCEEDED: "Đã hoàn vào Ví StillGood",
  FAILED: "Hoàn tiền thất bại",
  CANCELLED: "Đã hủy (người mua rút yêu cầu)",
};
const walletNext: Record<string, { value: string; text: string }[]> = {
  PENDING: [
    { value: "SUCCEEDED", text: "Hoàn tiền vào Ví StillGood" },
    { value: "FAILED", text: "Đánh dấu thất bại" },
  ],
};
const refundStatusLabel: Record<string, string> = {
  AWAITING_BANK_INFO: "Chờ khách cung cấp thông tin ngân hàng",
  PENDING: "Chờ admin chuyển khoản",
  PROCESSING: "Đang chuyển khoản",
  SUCCEEDED: "Đã hoàn tiền",
  FAILED: "Hoàn tiền thất bại",
  CANCELLED: "Đã hủy (người mua rút yêu cầu)",
};
const refundStatusTone: Record<string, string> = {
  AWAITING_BANK_INFO: "pending",
  PENDING: "pending",
  PROCESSING: "info",
  SUCCEEDED: "ok",
  FAILED: "bad",
};
const refundNext: Record<string, { value: string; text: string }[]> = {
  AWAITING_BANK_INFO: [{ value: "CANCELLED", text: "Hủy yêu cầu hoàn tiền" }],
  PENDING: [
    { value: "PROCESSING", text: "Bắt đầu chuyển khoản" },
    { value: "FAILED", text: "Đánh dấu thất bại" },
  ],
  PROCESSING: [
    { value: "SUCCEEDED", text: "Xác nhận đã hoàn tiền" },
    { value: "FAILED", text: "Đánh dấu thất bại" },
  ],
};

export function RefundPanel({
  complaintId,
  status,
  onChanged,
}: {
  complaintId: number;
  maChiTietDonHang: number;
  maGiaoDich: number | null;
  itemValue: number;
  eligible: boolean;
  status: string;
  onChanged?: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Raw[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  // Full bank details are fetched only when an admin asks (each read is logged on the server) and live only in this component.
  const [bank, setBank] = useState<Raw | null>(null);
  const [bankBusy, setBankBusy] = useState(false);

  useEffect(() => {
    let active = true;
    request(`/api/refunds?maKhieuNai=${complaintId}`)
      .then((result) => {
        if (active) setRows(list(result));
      })
      .catch((e) => {
        if (active)
          setError(e instanceof Error ? e.message : "Không tải được hoàn tiền.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [complaintId, version]);

  const walletFlow = rows.length === 0 || rows.every((r) => str(r.hinhThucHoan) !== "BANK");
  // Where it stands, from the refund rows: bank details missing, waiting for the transfer / the wallet credit, paid.
  const stepNow = walletFlow
    ? rows.some((r) => str(r.trangThai) === "SUCCEEDED")
      ? 3
      : rows.some((r) => str(r.trangThai) === "PENDING")
        ? 2
        : 1
    : rows.some((r) => str(r.trangThai) === "SUCCEEDED")
    ? 4
    : rows.some((r) => ["PENDING", "PROCESSING"].includes(str(r.trangThai)))
      ? 3
      : rows.some((r) => str(r.trangThai) === "AWAITING_BANK_INFO")
        ? 2
        : 1;
  // Every attempt failed and none is in flight or done: the complaint would stay stuck unless staff retry or close it.
  const allFailed =
    rows.some((r) => str(r.trangThai) === "FAILED") &&
    rows.every((r) => ["FAILED", "CANCELLED"].includes(str(r.trangThai)));

  async function showBank() {
    setBankBusy(true);
    setError("");
    try {
      setBank(raw(await request(`/api/refunds/bank-info/${complaintId}`)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xem được thông tin ngân hàng.");
    } finally {
      setBankBusy(false);
    }
  }

  async function advance(id: number, trangThai: string, extra: object = {}) {
    setBusyId(id);
    setError("");
    try {
      await send(`/api/refunds/${id}/status`, "PATCH", { trangThai, ...extra });
      setConfirming(null);
      setVersion((v) => v + 1);
      await onChanged?.().catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không cập nhật được hoàn tiền.");
    } finally {
      setBusyId(null);
    }
  }

  // Confirming a refund as paid needs proof of the real transfer: a reference and/or an image of the receipt.
  async function confirmPaid(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const reference = str(form.get("maThamChieu")).trim();
    const file = form.get("chungTu");
    const proof = file instanceof File && file.size > 0 ? file : null;
    if (!reference && !proof) {
      setError("Nhập mã giao dịch hoàn tiền hoặc đính kèm ảnh chứng từ chuyển tiền.");
      return;
    }
    setBusyId(id);
    setError("");
    try {
      let chungTuUrl: string | undefined;
      if (proof) {
        validateEvidence([proof]);
        chungTuUrl = await uploadImage(proof, "complaint-images");
      }
      await send(`/api/refunds/${id}/status`, "PATCH", {
        trangThai: "SUCCEEDED",
        maThamChieu: reference || undefined,
        chungTuUrl,
      });
      setConfirming(null);
      setVersion((v) => v + 1);
      await onChanged?.().catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không xác nhận được hoàn tiền.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return null;

  return (
    <div className="refund-panel">
      <h3>Hoàn tiền</h3>
      <div className="cx-stepper" aria-label="Tiến trình hoàn tiền">
        {(walletFlow ? walletRefundSteps : refundSteps.slice(0, 5)).map((name, i) => (
          <div
            key={name}
            className={"cx-step" + (i < stepNow ? " done" : i === stepNow ? " current" : "")}
          >
            {name}
          </div>
        ))}
      </div>
      {rows.length === 0 && <p className="small">Chưa có yêu cầu hoàn tiền.</p>}
      {rows.map((r) => {
        const rowId = num(r.maHoanTien);
        const state = str(r.trangThai);
        const toWallet = str(r.hinhThucHoan) === "WALLET";
        const nextActions = (toWallet ? walletNext : refundNext)[state];
        return (
          <div className="refund-row" key={rowId}>
            <div className="refund-summary">
              <div className="refund-amount"><span>Số tiền hoàn</span><strong>{num(r.soTienHoan).toLocaleString("vi-VN")} đ</strong></div>
              <span className={`badge ${refundStatusTone[state] ?? "pending"}`}>
                {(toWallet ? walletStatusLabel : refundStatusLabel)[state] || state}
              </span>
            </div>
            <p className="small">{str(r.lyDo)}</p>
            {state === "AWAITING_BANK_INFO" && (
              <p className="small">
                Người mua chưa nhập tài khoản ngân hàng nhận tiền. Chỉ chuyển khoản được sau khi họ cung cấp.
              </p>
            )}
            {!toWallet && r.coThongTinNganHang === true && ["PENDING", "PROCESSING", "SUCCEEDED"].includes(state) && (
              <div className="refund-bank">
                {bank ? (
                  <>
                    <p>
                      <b>{str(bank.tenNganHang)}</b> · <b>{str(bank.soTaiKhoan)}</b> · {str(bank.tenChuTaiKhoan)}
                    </p>
                    <p className="small">
                      Số tiền được duyệt: <b>{num(bank.soTienDuyet).toLocaleString("vi-VN")}đ</b>. Mỗi lần xem thông tin ngân hàng đều được ghi lại.
                    </p>
                    <button type="button" className="secondary" onClick={() => setBank(null)}>
                      Ẩn thông tin ngân hàng
                    </button>
                  </>
                ) : (
                  <button type="button" className="secondary" disabled={bankBusy} onClick={() => void showBank()}>
                    {bankBusy ? "Đang tải…" : "Xem thông tin ngân hàng để chuyển khoản"}
                  </button>
                )}
              </div>
            )}
            {state === "SUCCEEDED" && toWallet && (
              <p className="small">Số tiền đã được cộng vào Ví StillGood của người mua.</p>
            )}
            {state === "SUCCEEDED" && !toWallet && (
              <p className="small">
                {str(r.maGiaoDichHoanDoiTac) &&
                  `Mã giao dịch hoàn: ${str(r.maGiaoDichHoanDoiTac)}. `}
                {str(r.chungTuUrl) && (
                  <PrivateMedia src={str(r.chungTuUrl)}>
                    Xem chứng từ
                  </PrivateMedia>
                )}
              </p>
            )}
            {nextActions && confirming !== rowId && (
              <div className="refund-actions">
                {nextActions.map((n) => (
                  <button
                    key={n.value}
                    className={n.value === "FAILED" ? "secondary" : "primary"}
                    disabled={busyId === rowId}
                    onClick={() =>
                      n.value === "SUCCEEDED"
                        ? setConfirming(rowId)
                        : void advance(rowId, n.value)
                    }
                  >
                    {n.text}
                  </button>
                ))}
              </div>
            )}
            {confirming === rowId && toWallet && (
              <div className="feedback-form refund-form">
                <p className="small">
                  {num(r.soTienHoan).toLocaleString("vi-VN")}đ sẽ được cộng ngay vào Ví StillGood của người mua. Thao tác này không hoàn tác được.
                </p>
                <div className="refund-actions">
                  <button type="button" className="primary" disabled={busyId === rowId} onClick={() => void advance(rowId, "SUCCEEDED")}>
                    {busyId === rowId ? "Đang hoàn tiền…" : "Xác nhận hoàn vào ví"}
                  </button>
                  <button type="button" className="secondary" disabled={busyId === rowId} onClick={() => setConfirming(null)}>
                    Hủy
                  </button>
                </div>
              </div>
            )}
            {confirming === rowId && !toWallet && (
              <form
                className="feedback-form refund-form"
                onSubmit={(e) => void confirmPaid(e, rowId)}
              >
                <p className="small">
                  Hệ thống không tự chuyển tiền. Chỉ xác nhận sau khi bạn đã
                  chuyển tiền thật cho người mua, và lưu lại chứng từ.
                </p>
                <label className="field">
                  Mã giao dịch hoàn tiền (ngân hàng / MoMo)
                  <input name="maThamChieu" maxLength={100} />
                </label>
                <label className="field">
                  Ảnh chứng từ chuyển tiền
                  <input
                    type="file"
                    name="chungTu"
                    accept="image/jpeg,image/png,image/webp"
                  />
                </label>
                <div className="refund-actions">
                  <button className="primary" disabled={busyId === rowId}>
                    {busyId === rowId ? "Đang lưu…" : "Xác nhận đã hoàn tiền"}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busyId === rowId}
                    onClick={() => setConfirming(null)}
                  >
                    Hủy
                  </button>
                </div>
              </form>
            )}
          </div>
        );
      })}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {allFailed && (
        <p className="warning" role="alert">
          Các yêu cầu hoàn tiền đều thất bại. Vui lòng kiểm tra nguyên nhân trước khi tiếp tục xử lý hồ sơ.
        </p>
      )}
      {status === "ACCEPTED" && (
        <p className="small">
          Chỉ tạo được yêu cầu hoàn tiền sau khi chuyển khiếu nại sang “Đang giải
          quyết” (sau khi hết hạn kháng nghị của người bán hoặc người bán đồng ý).
        </p>
      )}

    </div>
  );
}
