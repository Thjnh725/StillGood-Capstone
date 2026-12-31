// Matches ShippingPricing.DefaultProductWeightGram in the API. This is only
// for the checkout estimate; the API calculates order weight from stored products.
// TODO: require weight for delivery-enabled products after legacy data is complete.
export const DEFAULT_PRODUCT_WEIGHT_GRAM = 500;

export function shippingWeight(items: readonly { weightGrams?: number | null; quantity: number }[]) {
  return items.reduce((total, item) => total + (item.weightGrams ?? DEFAULT_PRODUCT_WEIGHT_GRAM) * item.quantity, 0);
}
