"use client";
import { useEffect, useState } from 'react';
import { ApiError, raw, request, send, type Raw } from '../../lib/api';

export function useFulfillment(payload: string, enabled: boolean) {
  const [result, setResult] = useState<{ key: string; data?: Raw; error?: string }>();
  const [revision, setRevision] = useState(0);
  const key = `${payload}|${revision}`;
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { if (!document.hidden) setRevision(v => v + 1); };
    const validUntil = Date.parse(String(result?.data?.validUntil ?? ''));
    // Refresh the server-issued validity boundary rather than polling. Hidden
    // tabs refresh when visible again, before their old acknowledgement is used.
    const timer = result?.key === key && Number.isFinite(validUntil)
      ? setTimeout(refresh, Math.max(1000, validUntil - Date.now() + 50))
      : undefined;
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, key, result]);
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setRevision(v => v + 1); };
    // Exact business boundary refresh; backend remains the decision maker.
    const vn = new Date(Date.now() + 7 * 3600_000);
    const base = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate()) - 7 * 3600_000;
    const boundary = [base + 18 * 3600_000, base + 86400_000].find(t => t > Date.now())!;
    const atBoundary = setTimeout(refresh, boundary - Date.now() + 1);
    window.addEventListener('stillgood:fulfillment-updated', refresh);
    return () => {
      clearTimeout(atBoundary);
      window.removeEventListener('stillgood:fulfillment-updated', refresh);
    };
  }, [revision]);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    const timer = setTimeout(() => {
      send('/api/shipping/evaluate', 'POST', JSON.parse(payload)).then(value => {
        if (alive) setResult({ key, data: raw(value) });
      }).catch(async error => {
        if (alive && error instanceof ApiError && [404, 405].includes(error.status)) {
          // A missing lot also returns 404. Confirm endpoint capability before downgrading.
          try {
            await request('/api/shipping/evaluation-capabilities');
            if (alive) setResult({ key, error: error.message });
            return;
          } catch (probe) {
            if (!(probe instanceof ApiError) || ![404, 405].includes(probe.status)) {
              if (alive) setResult({ key, error: probe instanceof Error ? probe.message : 'Không xác minh được khả năng đánh giá giao hàng.' });
              return;
            }
          }
          const payloadValue = JSON.parse(payload);
          setResult({ key, data: { mode: 'UNSUPPORTED', confirmation: '', options: payloadValue.stores.flatMap((s: Raw) =>
            ['STANDARD', 'EXPRESS', 'STORE_PICKUP'].map(method => ({ maCuaHang: s.maCuaHang, method, enforced: false,
              status: 'UNCONFIRMED', canSelect: false, reasons: [{ code: 'LEGACY_API', message: 'API hiện tại chưa hỗ trợ kiểm tra HSD/ETA mới. Checkout dùng kiểm tra hiện hành.' }] }))) } });
          return;
        }
        if (alive) setResult({ key, error: error instanceof Error ? error.message : 'Không đánh giá được phương thức nhận hàng.' });
      });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [payload, key, enabled]);
  return { data: result?.key === key ? result.data : undefined,
    error: result?.key === key ? result.error : undefined,
    loading: enabled && result?.key !== key };
}
