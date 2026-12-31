import { MarketplaceProvider } from "../features/shared/marketplace-provider";
import { MarketplaceShell } from "../components/layout/marketplace-shell";
import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";
export async function generateMetadata(): Promise<Metadata> {
  const h = await headers();
  const host = h.get("host") || "localhost:3000";
  const origin = `${host.startsWith("localhost") ? "http" : "https"}://${host}`;
  const title = "StillGood — Giá tốt hôm nay, sống xanh mỗi ngày";
  const description =
    "Khám phá sản phẩm còn hạn sử dụng với giá tốt. Mua sắm tiết kiệm, cùng giảm lãng phí với StillGood.";
  return {
    title,
    description,
    metadataBase: new URL(origin),
    icons: { icon: "/stillgood-icon.png" },
    openGraph: {
      title,
      description,
      locale: "vi_VN",
      type: "website",
      images: [
        {
          url: `${origin}/og.png`,
          width: 1734,
          height: 907,
          alt: "StillGood. Giá tốt hôm nay. Sống xanh mỗi ngày.",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [`${origin}/og.png`],
    },
  };
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;0,900;1,400;1,600&display=swap"
        />
      </head>
      <body>
        <MarketplaceProvider>
          <MarketplaceShell>{children}</MarketplaceShell>
        </MarketplaceProvider>
      </body>
    </html>
  );
}
