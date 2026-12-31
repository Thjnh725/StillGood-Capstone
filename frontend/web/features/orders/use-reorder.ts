"use client";
import { useState } from "react";
import { raw, request, send } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import type { ReorderPreviewData } from "./reorder-dialog";

export function useReorder({
  onSuccess,
}: {
  onSuccess?: () => void;
} = {}) {
  const [loadingOrderId, setLoadingOrderId] = useState<number | null>(null);
  const [preview, setPreview] = useState<ReorderPreviewData | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [executing, setExecuting] = useState(false);
  const { setNotice, setError } = useMarketplace();

  async function handleExecute(orderId: number) {
    if (executing) return;
    setExecuting(true);
    try {
      const res = raw(await send(`/api/orders/${orderId}/reorder`, "POST", {}));
      setDialogOpen(false);
      const msg =
        typeof res.message === "string"
          ? res.message
          : "Đã thêm sản phẩm vào giỏ hàng.";
      setNotice(msg);
      if (onSuccess) {
        onSuccess();
      } else {
        window.location.href = "/gio-hang";
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể thêm sản phẩm vào giỏ hàng."
      );
    } finally {
      setExecuting(false);
    }
  }

  async function startReorder(orderId: number) {
    if (loadingOrderId) return;
    setLoadingOrderId(orderId);
    try {
      const data = raw(
        await request(`/api/orders/${orderId}/reorder-preview`),
      ) as unknown as ReorderPreviewData;
      setPreview(data);

      if (!data.canReorder) {
        setError(
          "Các sản phẩm trong đơn này hiện không còn hàng hoặc không thể mua lại.",
        );
        return;
      }

      if (data.hasChanges) {
        setDialogOpen(true);
      } else {
        await handleExecute(orderId);
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Không thể kiểm tra thông tin mua lại.",
      );
    } finally {
      setLoadingOrderId(null);
    }
  }

  return {
    loadingOrderId,
    preview,
    dialogOpen,
    executing,
    startReorder,
    confirmReorder: () => preview && handleExecute(preview.orderId),
    closeDialog: () => {
      if (!executing) {
        setDialogOpen(false);
      }
    },
  };
}
