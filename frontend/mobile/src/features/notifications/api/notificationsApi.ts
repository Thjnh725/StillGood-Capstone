import { apiRequest } from '@/core/api/httpClient';
import type { NotificationItem, NotificationListResponse } from '../types';

function parseDuLieu(rawJson: string | null): Record<string, unknown> {
  if (!rawJson) return {};
  try {
    return JSON.parse(rawJson);
  } catch {
    return {};
  }
}

export async function getNotifications(signal?: AbortSignal): Promise<{ unread: number; items: NotificationItem[] }> {
  const data = await apiRequest<NotificationListResponse>({
    url: '/api/notifications',
    params: { limit: 30 },
    method: 'GET',
    signal,
  });

  return {
    unread: data.unread ?? 0,
    items: (data.items ?? []).map((x) => ({
      id: x.maThongBao,
      loai: x.loai,
      tieuDe: x.tieuDe,
      noiDung: x.noiDung,
      duLieu: parseDuLieu(x.duLieu),
      daDoc: x.daDoc,
      thoiGianTao: x.thoiGianTao,
    })),
  };
}

export async function markNotificationRead(id: number): Promise<void> {
  await apiRequest({
    url: `/api/notifications/${id}/read`,
    method: 'PATCH',
  });
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiRequest({
    url: '/api/notifications/read-all',
    method: 'POST',
  });
}

