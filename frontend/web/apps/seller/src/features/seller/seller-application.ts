import { raw, str } from "../../lib/api";

export function sellerApplicationComplete(value: unknown): boolean {
  const application = raw(value);
  const store = raw(application.store);
  const present = (v: unknown) => str(v).trim().length > 0;
  return present(application.email) && present(application.sdt)
    && /^\d{12}$/.test(str(application.cccd).trim())
    && present(application.anhCCCDMatTruoc) && present(application.anhCCCDMatSau)
    && present(store.tenCuaHang) && present(store.diaChi) && present(store.maSoThue)
    && present(store.hinhAnhGiayPhep) && present(store.loaiHinhKinhDoanh)
    && store.viDo != null && store.kinhDo != null;
}
