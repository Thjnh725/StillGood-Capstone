"use client";
import {
  Headset,
  MessageCircle,
  Menu,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { HeaderLocation } from "../../features/stores/header-location";
import { useMarketplace } from "../../features/shared/marketplace-provider";
import { NotificationBell } from "../../features/notifications/notification-bell";
import { useChatUnread } from "../../features/chat/use-chat-unread";
import { sellerUrl, resolveImageUrl } from "../../lib/api";

export function SiteHeader() {
  const {
    mobileMenu,
    path,
    query,
    setQuery,
    setOnlyDeals,
    setSort,
    setPage,
    router,
    cartCount,
    session,
    profile,
    setAuth,
    setMobileMenu,
    chatOpen,
    setChatOpen,
  } = useMarketplace();
  const chatUnread = useChatUnread();
  function submitSearch(value?: string) {
    setOnlyDeals(false);
    setSort("featured");
    setPage(1);
    if (value !== undefined) setQuery(value);
    if (path !== "/tim-kiem") router.push("/tim-kiem");
  }

  return (
    <>
      <div className="top-strip">
        <div className="top-strip-inner">
          <span>
            <Zap size={13} aria-hidden="true" />
            StillGood - Sàn thực phẩm cận hạn chất lượng · Tiết kiệm đến 50%
          </span>
          <div className="top-strip-actions">
            <span>
              <Headset size={13} aria-hidden="true" />
              Hotline: <b>1900 6868</b>
            </span>
            <a
              href={sellerUrl()}
              className="seller-channel-link"
              title="Kênh dành cho người bán và nhà phân phối thực phẩm"
            >
              <Store size={13} aria-hidden="true" />
              <span>Kênh Người Bán</span>
            </a>
          </div>
        </div>
      </div>
      <header>
        <div className="header-inner">
          <Link href="/" className="brand" aria-label="StillGood Trang chủ">
            <img src="/stillgood-logo.png" alt="StillGood" />
            <span>
              StillGood<span className="brand-dot">.</span>
            </span>
          </Link>
          <form
            className="header-search"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
          >
            <div className="header-search-box">
              <input
                aria-label="Tìm kiếm thực phẩm giá tốt"
                placeholder="Tìm sữa tươi, bánh mì, rau củ, đồ hộp… giá hời cận hạn"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                type="submit"
                className="header-search-submit"
                aria-label="Tìm kiếm"
              >
                <Search size={18} />
              </button>
            </div>
            <div className="header-suggest">
              {[
                "Sữa tươi",
                "Bánh mì",
                "Rau củ",
                "Trái cây",
                "Đồ hộp",
              ].map((k) => (
                <button
                  type="button"
                  key={k}
                  onClick={() => {
                    submitSearch(k);
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
          </form>
          <div className="header-actions">
            <HeaderLocation />
            {session && (
              <button
                type="button"
                className="icon-button chat-icon"
                aria-label="Tin nhắn"
                onClick={() => setChatOpen(!chatOpen)}
              >
                <MessageCircle size={22} />
                {chatUnread > 0 && (
                  <span className="header-chat-badge">{chatUnread}</span>
                )}
              </button>
            )}
            <NotificationBell />
            <Link
              className="icon-button cart-icon"
              href="/gio-hang"
              aria-label={`Giỏ hàng, ${cartCount} sản phẩm`}
            >
              <ShoppingCart size={22} />
              {cartCount > 0 && <span>{cartCount}</span>}
            </Link>
            {session ? (
              <Link
                href="/tai-khoan"
                className="account-avatar"
                aria-label="Hồ sơ tài khoản"
              >
                {profile.anhDaiDien || profile.AnhDaiDien ? (
                  <img
                    src={resolveImageUrl(
                      String(profile.anhDaiDien || profile.AnhDaiDien),
                    )}
                    alt="Ảnh đại diện"
                    style={{
                      width: "100%",
                      height: "100%",
                      borderRadius: "50%",
                      objectFit: "cover",
                    }}
                  />
                ) : (
                  session.fullName.slice(0, 1).toUpperCase()
                )}
              </Link>
            ) : (
              <button className="login-button" onClick={() => setAuth("login")}>
                Đăng nhập
              </button>
            )}
            <button
              className="icon-button mobile-toggle"
              aria-label="Mở menu"
              onClick={() => setMobileMenu(!mobileMenu)}
            >
              <Menu size={22} />
            </button>
          </div>
        </div>
        <div className="nav-row">
          <nav className={mobileMenu ? "main-nav opened" : "main-nav"}>
            {nav.map(([href, text]) => (
              <Link
                key={href}
                href={href}
                onClick={() => {
                  if (href === "/" || href === "/tim-kiem") {
                    setQuery("");
                    setOnlyDeals(href === "/tim-kiem");
                    setSort(href === "/tim-kiem" ? "discount" : "featured");
                    setPage(1);
                  }
                  setMobileMenu(false);
                }}
                className={path === href ? "selected" : ""}
              >
                {text}
              </Link>
            ))}
          </nav>
          <span className="nav-trust">
            <ShieldCheck size={16} /> Hạn dùng minh bạch 100% · Hoàn tiền nếu
            sai mô tả
          </span>
        </div>
      </header>
    </>
  );
}

const nav = [
  ["/", "Khám phá"],
  ["/tim-kiem", "Săn Deal Hot 🔥"],
  ["/cua-hang", "Cửa hàng đối tác"],
  ["/don-hang", "Đơn hàng của tôi"],
  ["/ho-tro", "Hỗ trợ & Khiếu nại"],
] as const;
