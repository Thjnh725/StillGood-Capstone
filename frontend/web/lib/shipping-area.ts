import provinces from "./shipping-provinces.json";

export function shippingProvince(address: string): string | null {
  const parts = address.split(",").map(part => part.toLowerCase().replace(/đ/g, "d")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "")
    .replace(/^(thanhpho|tinh|tp)/, ""))
    .filter(part => part && part !== "vietnam" && part !== "vn");
  return (provinces as Record<string, string>)[parts.at(-1) ?? ""] ?? null;
}

export function canExpress(storeAddress: string, buyerAddress: string): boolean {
  const province = shippingProvince(storeAddress);
  return province !== null && province === shippingProvince(buyerAddress);
}
