import { Flame, TrendingUp, Zap } from "lucide-react";
import { calculateDealTemperature } from "./deal-temperature-calc";

interface DealTemperatureProps {
  discount: number;
  expiryTone?: string;
  className?: string;
}

export function DealTemperature({
  discount,
  expiryTone,
  className = "",
}: DealTemperatureProps) {
  const result = calculateDealTemperature(discount, expiryTone);

  return (
    <div
      className={`deal-temperature deal-temperature--${result.tier} ${className}`}
      title={`Độ hot của deal: ${result.degrees}° (${result.tier === "hot" ? "Deal cực hot" : result.tier === "warm" ? "Deal hời" : "Giá tiết kiệm"})`}
      aria-label={`Độ hot của deal ${result.degrees} độ`}
    >
      {result.tier === "hot" && <Flame size={13} aria-hidden="true" />}
      {result.tier === "warm" && <Zap size={13} aria-hidden="true" />}
      {result.tier === "cool" && <TrendingUp size={13} aria-hidden="true" />}
      <span className="deal-temperature-degree">{result.label}</span>
      {result.tier === "hot" && (
        <span className="deal-temperature-tag">HOT</span>
      )}
    </div>
  );
}
