export type DealTier = "hot" | "warm" | "cool";

export interface DealTemperatureResult {
  degrees: number;
  tier: DealTier;
  isHot: boolean;
  label: string;
}

/**
 * Calculates deal hotness / temperature based on discount percentage and expiration urgency.
 * Inspired by mydealz's deal temperature meter.
 */
export function calculateDealTemperature(
  discount: number,
  expiryTone?: string,
): DealTemperatureResult {
  const safeDiscount = Math.max(0, Math.min(100, Math.round(discount || 0)));
  let bonus = 0;

  if (expiryTone === "urgent") bonus = 50;
  else if (expiryTone === "soon") bonus = 25;
  else if (expiryTone === "approaching") bonus = 10;

  const degrees = Math.round(safeDiscount * 2 + bonus);

  let tier: DealTier = "cool";
  if (degrees >= 100) {
    tier = "hot";
  } else if (degrees >= 40) {
    tier = "warm";
  }

  const label = `${degrees}°`;

  return {
    degrees,
    tier,
    isHot: tier === "hot",
    label,
  };
}
