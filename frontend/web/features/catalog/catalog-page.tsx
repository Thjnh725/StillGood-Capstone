"use client";
import {
  Apple,
  ArrowRight,
  BadgePercent,
  Beef,
  Cake,
  Coffee,
  Fish,
  Flame,
  Headset,
  LayoutDashboard,
  MapPin,
  Milk,
  Package,
  ShieldCheck,
  Soup,
  Sparkles,
  Store,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { Photo } from "../../components/ui/photo";
import { image, sellerUrl, str, num } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { CatalogGrid } from "./catalog-grid";
import { isVisibleCatalogCategory } from "../../lib/catalog-categories";

function getCategoryIcon(name: string) {
  const lower = name.toLowerCase();
  if (
    lower.includes("rau") ||
    lower.includes("củ") ||
    lower.includes("trái") ||
    lower.includes("hoa quả")
  ) {
    return { icon: Apple, color: "#16a34a" };
  }
  if (
    lower.includes("thịt") ||
    lower.includes("bò") ||
    lower.includes("heo") ||
    lower.includes("gà")
  ) {
    return { icon: Beef, color: "#dc2626" };
  }
  if (
    lower.includes("cá") ||
    lower.includes("hải sản") ||
    lower.includes("tôm")
  ) {
    return { icon: Fish, color: "#0284c7" };
  }
  if (lower.includes("sữa") || lower.includes("trứng")) {
    return { icon: Milk, color: "#eab308" };
  }
  if (lower.includes("bánh") || lower.includes("ngọt")) {
    return { icon: Cake, color: "#d97706" };
  }
  if (
    lower.includes("uống") ||
    lower.includes("nước") ||
    lower.includes("trà") ||
    lower.includes("cà phê")
  ) {
    return { icon: Coffee, color: "#0d9488" };
  }
  if (
    lower.includes("hộp") ||
    lower.includes("khô") ||
    lower.includes("gia vị")
  ) {
    return { icon: Soup, color: "#ea580c" };
  }
  return { icon: Package, color: "#087f45" };
}

export function CatalogPage() {
  const { path, categoryRows, category, setCategory } = useMarketplace();

  return (
    <>
      {path === "/" && (
        <>
          <section className="promo-grid">
            <div className="promo-main">
              <div className="promo-copy">
                <span className="promo-tag">
                  <Flame size={14} /> Săn deal cận hạn hot nhất hôm nay
                </span>
                <h1>
                  Tiết kiệm đến <em>50%</em>
                  <br />
                  Thực phẩm chuẩn ngon, an toàn
                </h1>
                <p>
                  Minh bạch hạn dùng từng lô hàng. Mua sắm thông minh, tiết kiệm
                  chi tiêu gia đình và cùng nhau giảm thiểu lãng phí thực phẩm
                  mỗi ngày.
                </p>
                <div className="promo-cta-row">
                  <a className="primary promo-cta-btn" href="#uu-dai">
                    Săn Deal Ngay <ArrowRight size={17} />
                  </a>
                  <span className="promo-pill-note">
                    <Sparkles size={14} /> Cập nhật giá giảm theo giờ
                  </span>
                </div>
              </div>
              <Photo
                src={image("photo-1542838132-92c53300491e")}
                alt="Thực phẩm tươi ngon tại cửa hàng đối tác StillGood"
              />
            </div>
            <Link href="/cua-hang" className="promo-side promo-side--a">
              <div className="promo-side-icon">
                <MapPin size={24} />
              </div>
              <b>Cửa hàng gần bạn</b>
              <span>Xem bản đồ vị trí &amp; nhận hàng trong ngày</span>
            </Link>
            <a href={sellerUrl()} className="promo-side promo-side--b">
              <div className="promo-side-icon">
                <Store size={24} />
              </div>
              <b>Bán hàng cùng StillGood</b>
              <span>Giải pháp xử lý hàng cận hạn, thu hồi vốn nhanh</span>
            </a>
          </section>

          <section className="service-strip" aria-label="Cam kết chất lượng">
            {services.map(({ Icon, title, detail }) => (
              <div key={title} className="service-item">
                <div className="service-icon">
                  <Icon size={24} />
                </div>
                <p>
                  <b>{title}</b>
                  <span>{detail}</span>
                </p>
              </div>
            ))}
          </section>
        </>
      )}

      <section className="discovery" id="uu-dai">
        <div className="discovery-header">
          <h2 className="block-title">
            <LayoutDashboard size={18} /> Danh mục sản phẩm
          </h2>
          <span className="discovery-subtitle">
            Chọn danh mục để xem ưu đãi tương ứng
          </span>
        </div>
        <div className="category-bar">
          <button
            className={category === "Tất cả" ? "category selected" : "category"}
            onClick={() => setCategory("Tất cả")}
            aria-pressed={category === "Tất cả"}
          >
            <span className="category-icon" style={{ color: "#087f45" }}>
              <LayoutDashboard size={22} />
            </span>
            <span className="category-name">Tất cả</span>
          </button>
          {categoryRows.filter((x) => isVisibleCatalogCategory(str(x.tenDanhMuc))).map((x) => {
            const name = str(x.tenDanhMuc);
            const { icon: CatIcon, color } = getCategoryIcon(name);
            const id = num(x.maDanhMuc);
            const isSelected = category === name;
            return (
              <button
                key={id}
                className={isSelected ? "category selected" : "category"}
                onClick={() => setCategory(name)}
                aria-pressed={isSelected}
              >
                <span
                  className="category-icon"
                  style={{ color: isSelected ? "#fff" : color }}
                >
                  <CatIcon size={22} />
                </span>
                <span className="category-name">{name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <CatalogGrid />
    </>
  );
}

const services = [
  {
    Icon: ShieldCheck,
    title: "Hạn dùng minh bạch",
    detail: "Ghi rõ ngày hết hạn từng lô",
  },
  {
    Icon: BadgePercent,
    title: "Giá giảm sâu",
    detail: "Tiết kiệm 30% đến 70%",
  },
  {
    Icon: Truck,
    title: "Nhận hàng linh hoạt",
    detail: "Giao tận nơi hoặc nhận tại shop",
  },
  {
    Icon: Headset,
    title: "Đảm bảo quyền lợi",
    detail: "Hỗ trợ xử lý khiếu nại và hoàn tiền",
  },
];
