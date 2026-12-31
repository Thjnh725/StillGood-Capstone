"use client";
import { Modal } from "../../components/ui/modal";
import { Photo } from "../../components/ui/photo";
import { money } from "../../lib/api";
import { AlertTriangle, CheckCircle, ShoppingBag, XCircle } from "lucide-react";

export interface ReorderItem {
  maChiTietDonHang: number;
  maSanPham?: number;
  tenSanPham: string;
  hinhAnh?: string;
  oldPrice: number;
  newPrice?: number;
  requestedQuantity: number;
  availableQuantity: number;
  status: "AVAILABLE" | "ADJUSTED_QUANTITY" | "PRICE_CHANGED" | "OUT_OF_STOCK" | "UNAVAILABLE";
  statusText: string;
  lotId?: number;
  hanSuDung?: string;
}

export interface ReorderPreviewData {
  orderId: number;
  canReorder: boolean;
  hasChanges: boolean;
  totalItems: number;
  addedCount: number;
  adjustedCount: number;
  unavailableCount: number;
  items: ReorderItem[];
}

export function ReorderModal({
  preview,
  onClose,
  onConfirm,
  executing,
}: {
  preview: ReorderPreviewData;
  onClose: () => void;
  onConfirm: () => void;
  executing: boolean;
}) {
  return (
    <Modal
      title={`Xác nhận mua lại đơn hàng #${preview.orderId}`}
      onClose={onClose}
      wide
    >
      <div className="reorder-dialog-body" style={{ padding: "16px 20px" }}>
        {preview.hasChanges && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 12,
              padding: "12px 16px",
              background: "#fffbeb",
              border: "1px solid #fde68a",
              borderRadius: 8,
              marginBottom: 16,
              color: "#92400e",
              fontSize: 14,
            }}
          >
            <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <strong>Lưu ý về tồn kho và giá bán hiện tại:</strong>
              <p style={{ margin: "4px 0 0", lineHeight: 1.4 }}>
                Một số sản phẩm trong đơn cũ đã thay đổi giá hoặc số lượng tồn kho khả dụng. Vui lòng kiểm tra lại danh sách trước khi đưa vào giỏ hàng.
              </p>
            </div>
          </div>
        )}

        <div
          style={{
            maxHeight: "360px",
            overflowY: "auto",
            display: "flex",
            flexDirection: "column",
            gap: 12,
            paddingRight: 4,
          }}
        >
          {preview.items.map((item) => {
            const isOutOfStock =
              item.status === "OUT_OF_STOCK" || item.status === "UNAVAILABLE";
            const isPriceChanged =
              item.newPrice != null && item.newPrice !== item.oldPrice;
            const isQtyAdjusted =
              item.availableQuantity < item.requestedQuantity &&
              item.availableQuantity > 0;

            return (
              <div
                key={item.maChiTietDonHang}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 14,
                  padding: "12px",
                  borderRadius: 8,
                  border: isOutOfStock
                    ? "1px dashed #cbd5e1"
                    : "1px solid #e2e8f0",
                  background: isOutOfStock ? "#f8fafc" : "#ffffff",
                  opacity: isOutOfStock ? 0.75 : 1,
                }}
              >
                <div
                  style={{
                    width: 56,
                    height: 56,
                    borderRadius: 6,
                    overflow: "hidden",
                    flexShrink: 0,
                  }}
                >
                  <Photo src={item.hinhAnh ?? ""} alt={item.tenSanPham} />
                </div>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                    }}
                  >
                    <b
                      style={{
                        fontSize: 14,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        maxWidth: "320px",
                      }}
                    >
                      {item.tenSanPham}
                    </b>

                    {item.status === "AVAILABLE" && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#166534",
                          background: "#dcfce7",
                          padding: "2px 8px",
                          borderRadius: 4,
                        }}
                      >
                        Sẵn sàng
                      </span>
                    )}
                    {item.status === "PRICE_CHANGED" && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#1e40af",
                          background: "#dbeafe",
                          padding: "2px 8px",
                          borderRadius: 4,
                        }}
                      >
                        Thay đổi giá
                      </span>
                    )}
                    {item.status === "ADJUSTED_QUANTITY" && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#b45309",
                          background: "#fef3c7",
                          padding: "2px 8px",
                          borderRadius: 4,
                        }}
                      >
                        Giảm số lượng
                      </span>
                    )}
                    {isOutOfStock && (
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color: "#991b1b",
                          background: "#fee2e2",
                          padding: "2px 8px",
                          borderRadius: 4,
                        }}
                      >
                        {item.status === "UNAVAILABLE"
                          ? "Ngừng bán"
                          : "Hết hàng"}
                      </span>
                    )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: "12px",
                      marginTop: 4,
                      fontSize: 13,
                    }}
                  >
                    <span>
                      Số lượng:{" "}
                      {isQtyAdjusted ? (
                        <>
                          <del style={{ color: "#94a3b8" }}>
                            {item.requestedQuantity}
                          </del>{" "}
                          <strong style={{ color: "#b45309" }}>
                            {item.availableQuantity}
                          </strong>
                        </>
                      ) : (
                        <strong>{item.requestedQuantity}</strong>
                      )}
                    </span>

                    <span>
                      Đơn giá:{" "}
                      {isPriceChanged ? (
                        <>
                          <del style={{ color: "#94a3b8" }}>
                            {money(item.oldPrice)}
                          </del>{" "}
                          <strong style={{ color: "#166534" }}>
                            {money(item.newPrice!)}
                          </strong>
                        </>
                      ) : (
                        <strong>{money(item.oldPrice)}</strong>
                      )}
                    </span>
                  </div>

                  <p
                    style={{
                      margin: "4px 0 0",
                      fontSize: 12,
                      color: isOutOfStock
                        ? "#dc2626"
                        : isQtyAdjusted
                          ? "#b45309"
                          : "#64748b",
                    }}
                  >
                    {item.statusText}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 20,
            paddingTop: 16,
            borderTop: "1px solid #e2e8f0",
          }}
        >
          <div style={{ fontSize: 13, color: "#64748b" }}>
            Sẽ thêm <b>{preview.addedCount}</b> / {preview.totalItems} sản phẩm vào giỏ hàng
          </div>

          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              className="secondary"
              onClick={onClose}
              disabled={executing}
            >
              Hủy
            </button>
            <button
              type="button"
              className="primary"
              onClick={onConfirm}
              disabled={executing || !preview.canReorder}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <ShoppingBag size={16} />
              {executing ? "Đang thêm vào giỏ…" : "Thêm vào giỏ hàng"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
