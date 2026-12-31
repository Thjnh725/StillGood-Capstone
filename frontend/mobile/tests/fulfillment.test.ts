import { apiRequest } from '../src/core/api/httpClient';
import { evaluateFulfillment } from '../src/features/checkout/api/checkoutApi';
import type { ShippingEvaluation } from '../src/features/checkout/types/checkout';
jest.mock('../src/core/api/httpClient', () => ({ apiRequest: jest.fn() }));

describe('Backend fulfillment contract', () => {
  beforeEach(() => jest.mocked(apiRequest).mockReset());
  it.each(['DISABLED', 'SHADOW', 'ENFORCE'])('preserves %s and keeps unknown safety separate from enforcement', async mode => {
    const response = { mode, options: [{ canSelect: false, enforced: mode === 'ENFORCE', status: 'UNCONFIRMED' }] };
    jest.mocked(apiRequest).mockResolvedValueOnce(response);
    expect(await evaluateFulfillment({ stores: [] })).toBe(response);
  });
  it('supports an old API without claiming B2 approval', async () => {
    jest.mocked(apiRequest).mockRejectedValue({ status: 404 });
    const response = await evaluateFulfillment({ stores: [{ maCuaHang: 2 }] });
    expect(response.mode).toBe('UNSUPPORTED');
    expect(response.options).toHaveLength(3);
    expect(response.options.every(o => o.enforced === false && !o.canSelect && o.status === 'UNCONFIRMED')).toBe(true);
  });
  it('does not misinterpret a missing lot as an old API', async () => {
    const error = { status: 404, message: 'Lot not found' };
    jest.mocked(apiRequest).mockRejectedValueOnce(error).mockResolvedValueOnce({ supported: true });
    await expect(evaluateFulfillment({ stores: [] })).rejects.toBe(error);
  });
  it.each([401, 403, 409, 500, 0])('does not downgrade error %s to legacy checkout', async status => {
    const error = { status };
    jest.mocked(apiRequest).mockRejectedValueOnce(error);
    await expect(evaluateFulfillment({ stores: [] })).rejects.toBe(error);
    expect(apiRequest).toHaveBeenCalledTimes(1);
  });
  it('uses the shared server decision without inventing ETA, fee or recommendations', async () => {
    const response: ShippingEvaluation = { confirmation: 'server-hash', evaluatedAt: '2026-11-13T11:00:00Z', validUntil: '2026-11-13T11:02:00Z', options: [{ maCuaHang: 2, method: 'EXPRESS', status: 'INELIGIBLE', canSelect: false, reasons: [{ code: 'EXPRESS_TODAY_CUTOFF', message: 'Hỏa tốc hết hạn hôm nay đã quá 18:00', maLoList: [7] }], fee: 20000, payableFee: 20000, etaFrom: '2026-11-13T15:00:00Z', etaTo: '2026-11-13T19:00:00Z', etaSource: 'INTERNAL_ESTIMATE', feeSource: 'INTERNAL_TARIFF', recommended: false }] };
    jest.mocked(apiRequest).mockResolvedValueOnce(response);
    const request = { items: [{ maLo: 7, soLuong: 1 }], stores: [{ maCuaHang: 2, loaiNhanHang: 'DELIVERY', maDiaChi: 3, loaiDichVu: 'EXPRESS' }] };
    const before = JSON.stringify(request);
    expect(await evaluateFulfillment(request)).toEqual(response);
    expect(apiRequest).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/shipping/evaluate', method: 'POST', data: request }));
    expect(JSON.stringify(request)).toBe(before);
  });
});
