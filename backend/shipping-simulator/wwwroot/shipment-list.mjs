export function shipmentPage(rows, query, sort, page, pageSize = 10) {
  const normalize = value => String(value ?? "").toLocaleLowerCase("vi-VN").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
  const term = normalize(query).trim();
  const filtered = rows.filter(row => !term || normalize([row.maVanDon, row.maDonHang, row.tenNguoiNhan, row.tenCuaHang, row.diaChiLay, row.diaChiGiao].join(" ")).includes(term));
  // The API already returns newest first. Stable sort preserves that order for ties.
  if (sort === "cod") filtered.sort((a, b) => Number(b.soTienCOD ?? 0) - Number(a.soTienCOD ?? 0));
  if (sort === "retry") {
    const priority = row => ["RESCHEDULED", "DELIVERY_FAILED"].includes(row.trangThai) ? 1 : 0;
    filtered.sort((a, b) => priority(b) - priority(a));
  }
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  return { items: filtered.slice((current - 1) * pageSize, current * pageSize), total: filtered.length, pages, page: current };
}
