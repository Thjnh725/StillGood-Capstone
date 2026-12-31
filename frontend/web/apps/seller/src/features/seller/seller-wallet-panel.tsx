"use client";
import { PaginatedList } from "../../../../../packages/shared/paginated-list";
import { useEffect, useState } from "react";
import { Clock3, Wallet } from "lucide-react";
import { ApiError, list, money, num, raw, request, send, setSession, str, type Session, type Raw, formatApiDateTime } from "../../lib/api";

import { WalletWithdrawalForm } from "./wallet-withdrawal-form";
import type { withdrawalPayload } from "./withdrawal-utils";
import { useMarketplace } from "../shared/marketplace-provider";

const ledgerLabel: Record<string, string> = {
  TAM_GIU_DOANH_THU: "Doanh thu đơn hàng",
  HOA_HONG: "Hoa hồng sàn",
  PHI_THANH_TOAN: "Phí cổng thanh toán",
  KHUYEN_MAI_NGUOI_BAN: "Khuyến mãi cửa hàng tài trợ",
  TRU_HOAN_TIEN: "Hoàn tiền khiếu nại",
  HOAN_HOA_HONG: "Hoàn hoa hồng",
  PHI_XU_LY_KHIEU_NAI: "Phí xử lý khiếu nại",
  GIAI_PHONG: "Giải phóng số dư",
  RUT_TIEN: "Rút tiền",
};

export function SellerWalletPanel() {
  const { sellerStore } = useMarketplace();
  const [data, setData] = useState<Raw | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [password, setPassword] = useState("");

  useEffect(() => {
    let alive = true;
    if (!sellerStore) { setData(null); setLoading(false); return; }
    setLoading(true);
    setData(null);
    request(`/api/wallet?storeId=${sellerStore}`)
      .then((v) => {
        if (alive) {
          setData(raw(v));
          setError("");
        }
      })
      .catch((e) => {
        if (alive)
          setError(e instanceof Error ? e.message : "Không tải được ví.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [version, sellerStore]);
  const payoutBlocked = data?.payoutBlocked === true;

  async function withdraw(payload: ReturnType<typeof withdrawalPayload>): Promise<boolean> {
    setBusy(true);
    setError("");
    try {
      if (payoutBlocked) throw new Error(str(data?.payoutBlockReason));
      if (!password) throw new Error("Vui lòng nhập mật khẩu để xác nhận yêu cầu rút tiền.");
      const verified = await send("/api/auth/reauthenticate", "POST", { password }) as Session;
      setSession(verified);
      setPassword("");
      await send("/api/wallet/withdrawals", "POST", { ...payload, maCuaHang: sellerStore });
      setVersion((v) => v + 1);
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setVersion(v => v + 1);
      setError(
        e instanceof Error ? e.message : "Không gửi được yêu cầu rút tiền.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (loading)
    return (
      <section className="panel wallet-panel">
        <p>Đang tải ví…</p>
      </section>
    );
  const ledger = data ? list(data.ledger) : [];

  return (
    <section className="panel wallet-panel">
      <h2>
        <Wallet size={20} /> Ví cửa hàng
      </h2>
      <p className="small">
        Hoa hồng sàn hiện tại: {data ? (num(data.commissionRate) * 100).toFixed(0) : 0}%.
        Tiền từ đơn hàng được giữ trong thời gian 7 ngày theo quy định và chỉ
        được giải phóng khi đáp ứng đủ điều kiện. Thời gian giữ có thể kéo dài
        nếu phát sinh khiếu nại hoặc cửa hàng đang bị áp dụng chế tài.
      </p>
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      {payoutBlocked && <div className="warning" role="status">
        <strong>Tạm dừng rút tiền và chi trả</strong>
        <p>{str(data?.payoutBlockReason)}</p>
        {!!data?.lyDoKhoa && <p>Lý do: {str(data.lyDoKhoa)}</p>}
        {!!data?.khoaDen && <p>Hạn khóa: {formatApiDateTime(data.khoaDen)}. Việc chi trả chỉ tiếp tục sau khi trạng thái khóa được gỡ và yêu cầu được kiểm tra lại.</p>}
      </div>}
      <div className="wallet-balances">
        <div className="wallet-balance">
          <span>{payoutBlocked ? "Khả dụng (tạm dừng rút)" : "Khả dụng (có thể rút)"}</span>
          <strong>{money(data ? num(data.soDuKhaDung) : 0)}</strong>
        </div>
        <div className="wallet-balance held">
          <span>
            <Clock3 size={13} /> Đang giữ
          </span>
          <strong>{money(data ? num(data.soDuTamGiu) : 0)}</strong>
        </div>
      </div>
      <label className="field">Mật khẩu xác nhận rút tiền
        <input type="password" autoComplete="current-password" value={password} maxLength={72}
          onChange={event => setPassword(event.target.value)} disabled={busy || payoutBlocked} />
      </label>
      <WalletWithdrawalForm
        available={data ? num(data.soDuKhaDung) : 0}
        busy={busy}
        disabled={!data || payoutBlocked}
        onSubmit={withdraw}
      />
      <h3 className="wallet-history-title">Lịch sử giao dịch</h3>
      {!ledger.length ? (
        <p className="small">Chưa có giao dịch nào.</p>
      ) : (
        <ul className="wallet-ledger">
          {(<PaginatedList items={ledger} list>{(pageItems) => pageItems.map((l) => {
            const amount = num(l.soTien);
            return (
              <li className="wallet-ledger-row" key={num(l.maButToan)}>
                <div>
                  <b>{ledgerLabel[str(l.loaiBut)] || str(l.loaiBut)}</b>
                  <span className="small">
                    {formatApiDateTime(l.thoiGian)}
                    {!!l.ghiChu && ` · ${str(l.ghiChu)}`}
                  </span>
                </div>
                <b className={amount >= 0 ? "wallet-amount-plus" : "wallet-amount-minus"}>
                  {amount >= 0 ? "+" : ""}
                  {money(amount)}
                </b>
              </li>
            );
          })}</PaginatedList>)}
        </ul>
      )}
    </section>
  );
}
