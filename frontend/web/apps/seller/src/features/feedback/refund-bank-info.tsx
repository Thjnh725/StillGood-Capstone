"use client";
import { useEffect, useState, type FormEvent } from "react";
import { num, raw, request, send, str, type Raw } from "../../lib/api";
import { refundStep, refundSteps, walletRefundSteps } from "./feedback-api";

// Banks the buyer may pick from; the field also takes any other bank typed in.
const BANKS = [
  "Vietcombank",
  "VietinBank",
  "BIDV",
  "Agribank",
  "Techcombank",
  "MB Bank",
  "ACB",
  "Sacombank",
  "VPBank",
  "TPBank",
  "SHB",
  "HDBank",
  "VIB",
  "MSB",
  "OCB",
  "Eximbank",
];

// Where a refund stands (the same six steps staff see) and, for the buyer, the form for the bank details the refund is sent to.
// The details are sent straight to the server: nothing is kept in the browser, and only the last four digits ever come back.
export function RefundProgress({
  complaint,
  role,
  refresh,
}: {
  complaint: Raw;
  role: string;
  refresh: () => Promise<void>;
}) {
  const id = num(complaint.maKhieuNai);
  const status = str(complaint.trangThai);
  const isBuyer = role === "Buyer";
  const refunding = str(complaint.phuongAnXuLy) === "FULL_REFUND";
  const [saved, setSaved] = useState<{ bank: string; account: string; holder: string } | null | undefined>(undefined);
  // New refunds go into the buyer's StillGood wallet; only a refund opened under the old flow still asks for bank details.
  const [mode, setMode] = useState<"BANK" | "WALLET">("WALLET");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [version, setVersion] = useState(0);

  // Only a buyer whose refund has been agreed has bank details to look up.
  const watching = isBuyer && refunding && ["ACCEPTED", "RESOLVING", "RESOLVED", "CLOSED"].includes(status);
  useEffect(() => {
    if (!watching) return;
    let active = true;
    request(`/api/complaints/${id}/bank-info`)
      .then((value) => {
        if (!active) return;
        const v = raw(value);
        setMode(str(v.hinhThuc) === "BANK" ? "BANK" : "WALLET");
        setSaved(
          v.daCo === true
            ? { bank: str(v.tenNganHang), account: str(v.soTaiKhoan), holder: str(v.tenChuTaiKhoan) }
            : null,
        );
      })
      .catch(() => {
        if (active) setSaved(null);
      });
    return () => {
      active = false;
    };
  }, [id, watching, version]);

  const current = watching ? saved : null;
  const hasBank = isBuyer ? current != null : undefined;
  const bankFlow = mode === "BANK";
  const step = refundStep(complaint, current === undefined ? undefined : hasBank, mode);
  if (step === null) return null;
  // Open until the money is on its way; the server refuses changes after that.
  const canEnter = bankFlow && isBuyer && refunding && ["ACCEPTED", "RESOLVING"].includes(status);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const element = event.currentTarget;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await send(`/api/complaints/${id}/bank-info`, "PUT", {
        tenNganHang: str(form.get("bank")).trim(),
        soTaiKhoan: str(form.get("account")).trim(),
        tenChuTaiKhoan: str(form.get("holder")).trim(),
      });
      element.reset();
      setEditing(false);
      setVersion((v) => v + 1);
      setMessage("Đã lưu thông tin ngân hàng. Quản trị viên sẽ chuyển khoản hoàn tiền cho bạn.");
      try {
        await refresh();
      } catch {
        // The saved details are shown anyway; the page refreshes on the next action.
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không lưu được thông tin ngân hàng.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="cd-refund" aria-label="Tiến trình hoàn tiền">
      <h3>Tiến trình hoàn tiền</h3>
      {step === 5 ? (
        <p className="cd-callout bad">
          <b>{refundSteps[5]}</b>
        </p>
      ) : (
        <div className="cd-stepper">
          {(bankFlow ? refundSteps.slice(0, 5) : walletRefundSteps).map((name, i) => (
            <div
              key={name}
              className={"cd-step" + (i < step ? " done" : i === step ? " current" : "")}
            >
              {name}
            </div>
          ))}
        </div>
      )}
      {bankFlow ? (
        <p className="cd-help">
          Hoàn tiền bằng chuyển khoản ngân hàng do quản trị viên thực hiện ngoài website.
        </p>
      ) : (
        <p className="cd-help">
          {step === 3
            ? "Tiền hoàn đã được cộng vào Ví StillGood của người mua. Không yêu cầu trả lại sản phẩm."
            : "Tiền hoàn sẽ được cộng vào Ví StillGood sau khi quản trị viên xác nhận. Không yêu cầu trả lại sản phẩm."}{" "}
          {isBuyer && <a href="/vi-stillgood">Xem Ví StillGood</a>}
        </p>
      )}
      {bankFlow && isBuyer && current && !editing && (
        <div className="cd-bank-saved">
          <p>
            <b>Tài khoản nhận hoàn tiền:</b> {current.bank} · {current.account} · {current.holder}
          </p>
          {canEnter && (
            <button type="button" className="cd-btn" onClick={() => setEditing(true)}>
              Sửa thông tin ngân hàng
            </button>
          )}
        </div>
      )}
      {canEnter && (!current || editing) && current !== undefined && (
        <form noValidate onSubmit={save} className="cd-form" autoComplete="off">
          <p className="cd-help">
            Khoản hoàn đã được chấp nhận. Nhập tài khoản ngân hàng bạn muốn nhận tiền. Thông tin này chỉ quản trị viên xem được; người bán không thấy.
          </p>
          <div className="cd-field">
            <label className="cd-label" htmlFor="rb-bank">
              Ngân hàng <small>(bắt buộc)</small>
            </label>
            <input id="rb-bank" name="bank" list="rb-banks" maxLength={100} required autoComplete="off" />
            <datalist id="rb-banks">
              {BANKS.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>
          <div className="cd-field">
            <label className="cd-label" htmlFor="rb-account">
              Số tài khoản <small>(bắt buộc, 6 đến 20 chữ số)</small>
            </label>
            <input id="rb-account" name="account" inputMode="numeric" maxLength={32} required autoComplete="off" />
          </div>
          <div className="cd-field">
            <label className="cd-label" htmlFor="rb-holder">
              Tên chủ tài khoản <small>(bắt buộc, đúng như trên thẻ/tài khoản)</small>
            </label>
            <input id="rb-holder" name="holder" maxLength={100} required autoComplete="off" />
          </div>
          <div className="cd-buttons">
            <button className="cd-btn primary" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu thông tin ngân hàng"}
            </button>
            {editing && (
              <button type="button" className="cd-btn" disabled={busy} onClick={() => setEditing(false)}>
                Hủy
              </button>
            )}
          </div>
        </form>
      )}
      {message && (
        <p role="status" className="cd-toast">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="cd-alert">
          {error}
        </p>
      )}
    </section>
  );
}
