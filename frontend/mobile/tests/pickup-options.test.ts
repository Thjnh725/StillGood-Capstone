import { currentPickupSlots, pickupDateOptions, pickupSlotFromApi, loadPickupSlots } from '../src/features/checkout/pickup-options';
import { apiTime } from '../src/shared/utils/datetime';
import { getPickupSlots } from '../src/features/checkout/api/checkoutApi';
import { apiRequest } from '../src/core/api/httpClient';

jest.mock('../src/core/api/httpClient', () => ({ apiRequest: jest.fn() }));

describe('Pickup without capacity and Vietnam dates', () => {
  const slot = pickupSlotFromApi({ maKhungGio: 4, gioBatDau: '18:30', gioKetThuc: '21:00' });
  it('reads the real pickup API contract without capacity fields', async () => {
    jest.mocked(apiRequest).mockResolvedValueOnce({ ngay: '2026-11-13', khungGio: [slot] });
    const result = await getPickupSlots(7, '2026-11-13');
    expect(result.khungGio).toEqual([slot]);
    expect(apiRequest).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/stores/7/pickup-slots', params: { ngay: '2026-11-13' },
    }));
  });
  it('maps slots without capacity; ignores legacy seat fields', () => {
    expect(slot).toEqual({ maKhungGio: 4, gioBatDau: '18:30', gioKetThuc: '21:00' });
    expect(pickupSlotFromApi({ ...slot, conCho: 0, daDay: true })).toEqual(slot);
  });
  it('only returns today and tomorrow and crosses Vietnam midnight', () => {
    expect(pickupDateOptions(Date.parse('2026-11-13T16:59:59Z')).map(x => x.value)).toEqual(['2026-11-13', '2026-11-14']);
    expect(pickupDateOptions(Date.parse('2026-11-13T17:00:00Z')).map(x => x.value)).toEqual(['2026-11-14', '2026-11-15']);
  });
  it.each([
    ['2026-12-31T17:00:00Z', ['2027-01-01', '2027-01-02']],
    ['2028-02-28T17:00:00Z', ['2028-02-29', '2028-03-01']],
    ['2026-04-30T00:00:00Z', ['2026-04-30', '2026-05-01']],
  ])('handles calendar boundary %s', (now, expected) => {
    expect(pickupDateOptions(Date.parse(now)).map(x => x.value)).toEqual(expected);
  });
  it('keeps ongoing slots, removes at exact end, and evaluates selected day', () => {
    const now = Date.parse('2026-11-13T13:00:00Z');
    expect(currentPickupSlots([slot], '2026-11-13', now)).toEqual([slot]);
    expect(currentPickupSlots([slot], '2026-11-13', Date.parse('2026-11-13T14:00:00Z'))).toEqual([]);
    expect(currentPickupSlots([slot], '2026-11-14', now)).toEqual([slot]);
  });
  it('rejects slots crossing the pickup deadline even if their start is earlier', () => {
    const now = Date.parse('2026-11-13T13:00:00Z');
    const end = Date.parse('2026-11-14T14:00:00Z');
    expect(currentPickupSlots([slot], '2026-11-14', now, end - 1)).toEqual([]);
    expect(currentPickupSlots([slot], '2026-11-14', now, end)).toEqual([slot]);
    expect(currentPickupSlots([slot], '2026-11-14', now, end, end)).toEqual([]);
    expect(currentPickupSlots([slot], '2026-11-14', end, end)).toEqual([]);
  });
  it('distinguishes fetch errors from empty days and retries independently of other stores', async () => {
    const fetchSlots = jest.fn().mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValueOnce({ khungGio: [] });
    const result = await loadPickupSlots([{ storeId: 1 }, { storeId: 2 }], () => '2026-11-13', fetchSlots);
    expect(result.errors[1]).toBe('Network unavailable');
    expect(result.errors[2]).toBeUndefined();
    expect(result.slots[2]).toEqual([]);
    const retried = await loadPickupSlots([{ storeId: 1 }], () => '2026-11-14', async () => ({ khungGio: [slot] }));
    expect(retried.errors).toEqual({});
    expect(retried.slots[1]).toEqual([slot]);
  });
});

describe('Legacy expiry instants are preserved, not extended to end of day', () => {
  it.each(['2026-11-13T17:00:00', '2026-12-31T17:00:00', '2028-02-29T00:00:00'])('reads zone-less legacy UTC %s', (stored) => {
    expect(apiTime(stored)).toBe(Date.parse(`${stored}Z`));
    expect(stored).not.toContain('23:59:59');
  });
  it('explains date-only conversion to 07:00 Vietnam and retains explicit offset', () => {
    expect(new Date('2026-11-14').toISOString()).toBe('2026-11-14T00:00:00.000Z');
    expect(apiTime('2026-11-14T07:00:00+07:00')).toBe(Date.parse('2026-11-14T00:00:00Z'));
    expect(new Date(apiTime('2026-11-13T17:00:00') + 7 * 3600_000).toISOString().slice(0, 10)).toBe('2026-11-14');
  });
});
