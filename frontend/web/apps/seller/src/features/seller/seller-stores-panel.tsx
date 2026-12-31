"use client";
import { useState } from "react";
import {
  AlertCircle,
  Calendar,
  MapPin,
  Package,
  Pencil,
  Phone,
  ShieldCheck,
  Store as StoreIcon,
} from "lucide-react";
import { useMarketplace } from "../shared/marketplace-provider";
import { SellerPickupSlotsPanel } from "./seller-pickup-slots-panel";
import { apiTime, resolveImageUrl } from "../../lib/api";

const statusLabel: Record<string, string> = {
  APPROVED: "Đã duyệt",
  PENDING: "Chờ duyệt",
  REJECTED: "Bị từ chối",
  REQUIRES_UPDATE: "Cần bổ sung",
};

function joinedLabel(iso?: string) {
  if (!iso) return "—";
  const start = apiTime(iso);
  if (!start) return "—";
  const days = Math.floor((Date.now() - start) / 86_400_000);
  if (days < 30) return `${Math.max(days, 0)} ngày trước`;
  if (days < 365) return `${Math.floor(days / 30)} tháng trước`;
  return `${Math.floor(days / 365)} năm trước`;
}

function StoreHeroAvatar({
  src,
  name,
  needsAttention,
}: {
  src?: string;
  name: string;
  needsAttention: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const resolved = src ? resolveImageUrl(src) : "";
  const isFailed = Boolean(resolved && failedSrc === resolved);

  return (
    <span className="store-hero-avatar">
      {resolved && !isFailed ? (
        <img
          src={resolved}
          alt={name}
          onError={() => setFailedSrc(resolved)}
        />
      ) : (
        <StoreIcon size={28} aria-hidden="true" />
      )}
      {needsAttention && (
        <span className="store-hero-alert" aria-hidden="true">
          <AlertCircle size={14} />
        </span>
      )}
    </span>
  );
}

export function SellerStoresPanel() {
  const {
    sellerStores: stores,
    setModal,
    setEditingStoreId,
  } = useMarketplace();
  return (
    <>
      {stores.map((s) => {
        const status = s.status || "PENDING";
        const needsAttention = status !== "APPROVED";
        return (
          <article className="panel store-hero-card" key={s.id}>
            <div className="store-hero-banner">
              <StoreHeroAvatar
                src={s.image}
                name={s.name}
                needsAttention={needsAttention}
              />
              <span className="store-hero-name">{s.name}</span>
            </div>
            <div className="store-stats-grid">
              <span className="store-stat">
                <ShieldCheck size={16} aria-hidden="true" />
                Trạng thái: <b>{statusLabel[status] || status}</b>
              </span>
              <span className="store-stat">
                <Package size={16} aria-hidden="true" />
                Sản phẩm: <b>{s.productCount ?? 0}</b>
              </span>
              <span className="store-stat">
                <Phone size={16} aria-hidden="true" />
                Hotline: <b>{s.hotline || "—"}</b>
              </span>
              <span className="store-stat">
                <Calendar size={16} aria-hidden="true" />
                Tham gia: <b>{joinedLabel(s.joinedAt)}</b>
              </span>
              <span className="store-stat store-stat-wide">
                <MapPin size={16} aria-hidden="true" />
                Địa chỉ: <b>{s.address}</b>
              </span>
            </div>
            {(status === "REJECTED" || status === "REQUIRES_UPDATE") && (
              <>
                {s.rejectionReason && (
                  <p className="warning" role="alert">
                    Lý do: {s.rejectionReason}
                  </p>
                )}
                <button
                  className="secondary"
                  onClick={() => {
                    setEditingStoreId(s.id);
                    setModal("store");
                  }}
                >
                  <Pencil size={15} />
                  Sửa và gửi lại
                </button>
              </>
            )}
          </article>
        );
      })}
      <SellerPickupSlotsPanel stores={stores} />
    </>
  );
}
