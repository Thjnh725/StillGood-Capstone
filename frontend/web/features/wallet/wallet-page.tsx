"use client";
import { Pagination } from "../../packages/shared/pagination";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, WalletCards } from "lucide-react";
import { Empty } from "../../components/ui/empty";
import { formatApiDateTime, list, money, num, raw, request, str, type Raw } from "../../lib/api";
import { AuthGate } from "../auth/auth-gate";
import { useMarketplace } from "../shared/marketplace-provider";

const typeLabel: Record<string, string> = {
  HOAN_TIEN_KHIEU_NAI: "Hoàn tiền khiếu nại",
  THANH_TOAN_DON_HANG: "Thanh toán đơn hàng",
};

export function WalletPage() {
  const { session } = useMarketplace();
  if (!session) return <AuthGate />;
  if (session.role !== "Buyer")
    return (
      <div className="panel wallet-page">
        <h2>Ví StillGood</h2>
        <p>Ví StillGood dành cho tài khoản người mua.</p>
      </div>
    );
  return <WalletView />;
}

function WalletView() {
  const [summary, setSummary] = useState<Raw | null>(null);
  const [rows, setRows] = useState<Raw[]>([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // Bumped to read the first page again (the retry button).
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    request(`/api/buyer-wallet?page=${page}`)
      .then((value) => {
        if (!alive) return;
        const body = raw(value);
        setSummary(body);
        const totalPages = Math.max(1, Math.ceil(num(body.tongGiaoDich) / (num(body.kichThuocTrang) || 20)));
        if (page > totalPages) { setPage(totalPages); return; }
        setRows(list(body.giaoDich));
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Không tải được Ví StillGood.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [page, reloadKey]);

  const retry = () => {
    setError("");
    setLoading(true);
    setPage(1);
    setReloadKey((k) => k + 1);
  };
  const changePage = (next: number) => {
    setError("");
    setLoading(true);
    setPage(next);
  };

  return (
    <div className="wallet-page">
      <section className="panel wallet-balance">
        <div className="wallet-balance-icon" aria-hidden>
          <WalletCards size={26} />
        </div>
        <div className="wallet-balance-main">
          <span>Số dư Ví StillGood</span>
          <strong aria-live="polite">{summary ? money(num(summary.soDu)) : "—"}</strong>
        </div>
        <dl className="wallet-balance-stats">
          <div>
            <dt>Tổng tiền đã nhận</dt>
            <dd>{summary ? money(num(summary.tongNhan)) : "—"}</dd>
          </div>
          <div>
            <dt>Tổng đã dùng thanh toán</dt>
            <dd>{summary ? money(num(summary.tongDaDung)) : "—"}</dd>
          </div>
        </dl>
      </section>

      <section className="panel wallet-history">
        <h2>Lịch sử giao dịch</h2>
        {error && (
          <p className="warning" role="alert">
            {error}{" "}
            <button type="button" className="secondary" onClick={retry}>
              Thử lại
            </button>
          </p>
        )}
        {!error && !loading && rows.length === 0 && (
          <Empty title="Chưa có giao dịch nào" detail="Tiền hoàn từ khiếu nại và các lần thanh toán bằng ví sẽ hiện ở đây." />
        )}
        {rows.length > 0 && (
          <ul className="wallet-list">
            {rows.map((row) => {
              const amount = num(row.soTien);
              const incoming = amount > 0;
              const orderId = num(row.maDonHang);
              return (
                <li key={num(row.maButToan)} className="wallet-item">
                  <span className={`wallet-item-icon ${incoming ? "in" : "out"}`} aria-hidden>
                    {incoming ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}
                  </span>
                  <div className="wallet-item-body">
                    <b>{typeLabel[str(row.loaiBut)] ?? "Giao dịch ví"}</b>
                    <span>{str(row.ghiChu)}</span>
                    <small>
                      {formatApiDateTime(row.thoiGian)}
                      {orderId > 0 && (
                        <>
                          {" · "}
                          <Link href={`/don-hang/${orderId}`}>Đơn #{orderId}</Link>
                        </>
                      )}
                    </small>
                  </div>
                  <div className="wallet-item-amount">
                    <strong className={incoming ? "in" : "out"}>
                      {incoming ? "+" : "−"}
                      {money(Math.abs(amount))}
                    </strong>
                    <small>Số dư: {money(num(row.soDuSau))}</small>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {loading && <p className="small">Đang tải…</p>}
        {summary && <Pagination currentPage={page} totalItems={num(summary.tongGiaoDich)}
          pageSize={num(summary.kichThuocTrang) || 20} disabled={loading}
          onPageChange={changePage} unit="giao dịch" />}

      </section>
    </div>
  );
}
