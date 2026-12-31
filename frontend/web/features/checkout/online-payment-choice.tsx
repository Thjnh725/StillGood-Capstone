import { ChevronDown, CreditCard } from "lucide-react";

export function OnlinePaymentChoice({ allowed, selected, onSelect }: {
  allowed: string[];
  selected: string;
  onSelect: (method: string) => void;
}) {
  const gateways = [
    { code: 'MOMO', label: 'Ví MoMo' },
    { code: 'PAYOS', label: 'Chuyển khoản ngân hàng · payOS' },
  ].filter(gateway => allowed.includes(gateway.code));
  if (!gateways.length) return null;
  const current = gateways.find(gateway => gateway.code === selected);
  return <details className="online-payment-choice">
    <summary className={`payment-option${current ? ' selected' : ''}`}>
      <CreditCard size={22} aria-hidden="true" />
      <span className="payment-option-copy">Thanh toán trực tuyến<small>{current?.label ?? "Chọn phương thức thanh toán"}</small></span>
      <ChevronDown size={18} aria-hidden="true" />
    </summary>
    <div className="payment-option-group" role="group" aria-label="Cổng thanh toán trực tuyến">
      {gateways.map(gateway => <button key={gateway.code} type="button"
        className={`payment-option${gateway.code === selected ? ' selected' : ''}`}
        aria-pressed={gateway.code === selected}
        onClick={() => onSelect(gateway.code)}>
        {gateway.label}
      </button>)}
    </div>
  </details>;
}
