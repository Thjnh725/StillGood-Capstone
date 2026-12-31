// Node-only test transport; no Node dependencies enter the mobile bundle.
const fs = require('node:fs');
const http = require('node:http');
import { evaluateFulfillment, submitCheckout } from '../src/features/checkout/api/checkoutApi';
import { CheckoutStoreGroup } from '../src/features/checkout/components/CheckoutStoreGroup';
import { apiRequest } from '../src/core/api/httpClient';
jest.mock('../src/core/api/httpClient', () => ({ apiRequest: jest.fn() }));
jest.mock('../src/shared/ui/RemoteImage', () => ({ RemoteImage: () => null }));
jest.mock('../src/shared/ui/ExpiryBadge', () => ({ ExpiryBadge: () => null }));
const fixtureFile = process.env.B2_HTTP_CLIENT_FIXTURE;
const live = fixtureFile ? describe : describe.skip;
live('Mobile contract and component tree against isolated B2 API (not device visual QA)', () => {
  it('uses real server options, fee, ETA and disabled reasons without automatic changes', async () => {
    const fixture = JSON.parse(fs.readFileSync(fixtureFile!, 'utf8'));
    expect(fixture.url).toMatch(/^http:\/\/localhost:\d+$/);
    jest.mocked(apiRequest).mockImplementation((params: any) => new Promise((resolve, reject) => {
      const request = http.request(fixture.url+params.url, { method: params.method,
        headers: { Authorization: 'Bearer '+fixture.token, 'Content-Type': 'application/json' } }, (response: any) => {
        let text=''; response.on('data', (chunk: unknown) => text+=chunk); response.on('end', () => {
          const data = JSON.parse(text);
          if (response.statusCode !== 200) reject({status:response.statusCode, message:data.message}); else resolve(data);
        });
      });
      request.on('error', reject); request.end(JSON.stringify(params.data));
    }));
    const evaluation = await evaluateFulfillment(fixture.request);
    expect(evaluation.mode).toBe('ENFORCE');
    const changeService = jest.fn(), changeMethod = jest.fn();
    for (const value of [evaluation, ...fixture.artifacts.map((a: any) => a.evaluation)]) {
      const before = JSON.stringify(value.options);
      const tree = CheckoutStoreGroup({ storeId:1, storeName:'TEST', lines:[], fulfillment:'DELIVERY',
        onChangeFulfillment:changeMethod, service:'STANDARD', onChangeService:changeService,
        selectedDate:'', onChangeDate:jest.fn(), pickupSlots:[], selectedSlotId:null, onSelectSlot:jest.fn(),
        onRetryPickup:jest.fn(), dateOptions:[], storeVoucherCode:'', onChangeStoreVoucherCode:jest.fn(),
        availableStoreVouchers:[], storeNote:'', onChangeStoreNote:jest.fn(), fulfillmentOptions:value.options,
        fulfillmentMode:value.mode });
      const nodes:any[]=[];
      function walk(node:any) { if (Array.isArray(node)) node.forEach(walk); else if (node && typeof node==='object') { nodes.push(node); walk(node.props?.children); } }
      walk(tree);
      const text = nodes.flatMap(n => [n.props?.children].flat()).filter(v => typeof v==='string').join(' ');
      for (const option of value.options) for (const reason of option.reasons) expect(text).toContain(reason.message);
      const buttons = nodes.filter(n => typeof n.props?.onPress==='function');
      const standard = buttons.find(n => JSON.stringify(n.props.children).includes('Tiêu chuẩn'));
      const express = buttons.find(n => JSON.stringify(n.props.children).includes('Hỏa tốc'));
      expect(standard?.props.disabled).toBe(!value.options.find((o:any) => o.method==='STANDARD').canSelect);
      expect(express?.props.disabled).toBe(!value.options.find((o:any) => o.method==='EXPRESS').canSelect);
      expect(JSON.stringify(value.options)).toBe(before);
    }
    expect(changeService).not.toHaveBeenCalled(); expect(changeMethod).not.toHaveBeenCalled();
    const checkoutRequest = { ...fixture.request, maLoList:[1], phuongThucThanhToan:'CASH' as const,
      maYeuCauThanhToan:'MOBILE-HTTP-'+Date.now(), xacNhanGiaoHang:null as string | null };
    await expect(submitCheckout(checkoutRequest)).rejects.toMatchObject({ status:409 });
    // Explicit user confirmation, not an automatic retry in application code.
    const refreshed = await evaluateFulfillment(fixture.request);
    checkoutRequest.xacNhanGiaoHang = refreshed.confirmation;
    const created = await submitCheckout(checkoutRequest);
    expect(created.orders).toHaveLength(1);
    expect(created.orders[0]?.trangThaiDonHang).toBe('PENDING_CONFIRMATION');
    const replay = await submitCheckout(checkoutRequest);
    expect(replay.maNhomDonHang).toBe(created.maNhomDonHang);
    expect(replay.orders.map(o => o.maDonHang)).toEqual(created.orders.map(o => o.maDonHang));
  });
});
