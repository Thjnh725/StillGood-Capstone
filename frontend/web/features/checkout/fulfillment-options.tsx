import { formatApiDate, formatEtaWindow, list, money, str, type Raw } from '../../lib/api';

function deliveryDays(from: unknown, to: unknown) {
  const day = (value: unknown) => formatApiDate(value, { timeZone: 'Asia/Ho_Chi_Minh' }).replace(/\/\d{4}$/, '');
  const start = day(from), end = day(to);
  return start === end ? start : `${start} – ${end}`;
}

export function FulfillmentOptions({ options, selected, onSelect, mode }: { options: Raw[]; selected: string; onSelect?: (method: string) => void; mode?: string }) {
  const pickupSuggested = !options.some(o => o.method !== 'STORE_PICKUP' && o.canSelect === true)
    && options.some(o => o.method === 'STORE_PICKUP' && o.canSelect === true);
  const visibleOptions = options.filter(o => !mode || (mode === 'STORE_PICKUP' ? o.method === 'STORE_PICKUP' : o.method !== 'STORE_PICKUP'));
  const advisoryCodes = new Set(['INTERNAL_ETA', 'ESTIMATED_WEIGHT']);
  return <div className="co-fulfillment-options" aria-live="polite">
    {pickupSuggested && <p>Bạn có thể chọn nhận tại cửa hàng. Hệ thống giữ nguyên phương thức hiện tại cho đến khi bạn đổi lựa chọn.</p>}
    {visibleOptions.map(o => {
    const method = str(o.method);
    const status = o.status === 'ELIGIBLE' ? 'Đủ điều kiện' : o.status === 'CAUTION' ? 'Cần lưu ý' : o.status === 'INELIGIBLE' ? 'Không đủ điều kiện' : 'Chưa thể xác nhận';
    const messages = [...new Set(list(o.reasons).map(r => str(r.message)))];
    const title = method === 'STANDARD' ? 'Tiêu chuẩn' : method === 'EXPRESS' ? 'Hỏa tốc' : 'Nhận tại cửa hàng';
    const blockingMessages = [...new Set(list(o.reasons).filter(r => !advisoryCodes.has(str(r.code))).map(r => str(r.message)))];
    const content = <>
      <strong>{method === 'STANDARD' ? 'Tiêu chuẩn' : method === 'EXPRESS' ? 'Hỏa tốc' : 'Nhận tại cửa hàng'}{method === selected ? ' · Đang chọn' : ''}{o.recommended ? ' · Đề xuất' : ''}</strong>
      <span>{o.enforced === false ? "Tham khảo HSD/ETA · " : ""}{status} · {o.payableFee == null ? 'Chưa xác định phí' : money(Number(o.payableFee))}</span>
      {o.etaFrom && o.etaTo ? <span>{method === 'STORE_PICKUP' ? formatEtaWindow(o.etaFrom, o.etaTo) : deliveryDays(o.etaFrom, o.etaTo)}{o.etaSource === 'INTERNAL_ESTIMATE' ? ' · Ước tính nội bộ' : ' · Khung giờ cửa hàng'}</span> : null}
      {messages.map(message => <small key={message}>{message}</small>)}
    </>;
    // Pickup needs a day/slot before it can become eligible. Opening its controls
    // does not confirm eligibility or allow checkout without that server decision.
    const canChoose = method === 'STORE_PICKUP' || o.enforced === false || o.canSelect === true;
    return onSelect ? <button type="button" key={method}
      className={`co-fulfillment-option co-fulfillment-choice${method === selected ? ' selected' : ''}`}
      aria-pressed={method === selected} disabled={!canChoose}
      onClick={() => { if (canChoose) onSelect(method); }}>
        <span className="co-service-heading">
          <span className="co-service-name"><span className="co-service-radio" aria-hidden="true" /><strong>{title}</strong>
            {o.recommended === true && <span className="co-service-badge">Đề xuất</span>}</span>
          <strong className="co-service-price">{o.payableFee == null ? 'Chưa có phí' : money(Number(o.payableFee))}</strong>
        </span>
        {!!o.etaFrom && !!o.etaTo && <span className="co-service-eta">Dự kiến {method === 'STORE_PICKUP' ? formatEtaWindow(o.etaFrom, o.etaTo) : deliveryDays(o.etaFrom, o.etaTo)}</span>}
        {o.canSelect !== true && o.enforced !== false && <span className="co-service-status">{status}</span>}
        {blockingMessages.map(message => <small key={message}>{message}</small>)}
      </button>
      : <div className="co-fulfillment-option" key={method}>{content}</div>;
  })}
  </div>;
}
