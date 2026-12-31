import type { PickupSlotItem } from './types/checkout';

export function pickupDateOptions(now = Date.now()) {
  const today = new Date(now + 7 * 3600_000).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  return [{ label: 'Hôm nay', value: today }, { label: 'Ngày mai', value: tomorrow }] as const;
}

export function pickupSlotFromApi(slot: Record<string, unknown>): PickupSlotItem {
  return { maKhungGio: Number(slot.maKhungGio), gioBatDau: String(slot.gioBatDau ?? ''), gioKetThuc: String(slot.gioKetThuc ?? '') };
}

export function currentPickupSlots(slots: PickupSlotItem[], day: string, now = Date.now(), deadline = Infinity, expiry = Infinity) {
  return slots.filter((slot) => Number.isFinite(slot.maKhungGio) && slot.maKhungGio > 0
    && Date.parse(`${day}T${slot.gioKetThuc.length === 5 ? slot.gioKetThuc + ':00' : slot.gioKetThuc}+07:00`) > now
    && Date.parse(`${day}T${slot.gioKetThuc.length === 5 ? slot.gioKetThuc + ':00' : slot.gioKetThuc}+07:00`) <= deadline
    && Date.parse(`${day}T${slot.gioKetThuc.length === 5 ? slot.gioKetThuc + ':00' : slot.gioKetThuc}+07:00`) < expiry);
}

export async function loadPickupSlots(
  stores: { storeId: number }[],
  dayFor: (storeId: number) => string,
  fetchSlots: (storeId: number, day: string) => Promise<{ khungGio: PickupSlotItem[] }>,
) {
  const slots: Record<number, PickupSlotItem[]> = {};
  const errors: Record<number, string> = {};
  for (const { storeId } of stores) {
    try { slots[storeId] = (await fetchSlots(storeId, dayFor(storeId))).khungGio; }
    catch (error) {
      slots[storeId] = [];
      errors[storeId] = error instanceof Error ? error.message : 'Không tải được khung giờ. Vui lòng thử lại.';
    }
  }
  return { slots, errors };
}
