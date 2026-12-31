"use client";
import Link from "next/link";
import { sellerUrl } from "../../lib/api";

export function SiteFooter() {
  return (
    <footer>
      <div className="footer-inner">
        <div className="footer-brand">
          <Link href="/" className="brand">
            <span>
              StillGood<span className="brand-dot">.</span>
            </span>
          </Link>
          <p>
            Sàn thương mại thực phẩm cận hạn: giá tốt hơn, hạn dùng minh bạch,
            giảm lãng phí mỗi ngày.
          </p>
        </div>
        <div className="footer-col">
          <h3>Mua sắm</h3>
          <Link href="/">Khám phá ưu đãi</Link>
          <Link href="/cua-hang">Cửa hàng đối tác</Link>
          <Link href="/don-hang">Đơn hàng của tôi</Link>
        </div>
        <div className="footer-col">
          <h3>Hỗ trợ</h3>
          <Link href="/ho-tro">Trung tâm hỗ trợ</Link>
          <Link href="/ho-tro">Khiếu nại &amp; hoàn tiền</Link>
          <Link href="/tai-khoan">Tài khoản</Link>
        </div>
        <div className="footer-col">
          <h3>Người bán</h3>
          <a href={sellerUrl()}>Kênh người bán</a>
          <a href={sellerUrl()}>Đăng ký bán hàng</a>
        </div>
      </div>
    </footer>
  );
}
