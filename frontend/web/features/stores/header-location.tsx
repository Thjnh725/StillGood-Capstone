"use client";
import { useId, useState } from "react";
import { ChevronDown, MapPin } from "lucide-react";
import provinces from "../../data/vietnam-provinces.json";
import { Modal } from "../../components/ui/modal";
import { SearchableSelect } from "../../components/ui/searchable-select";
import { useMarketplace } from "../shared/marketplace-provider";
import { BuyerLocationPanel } from "./buyer-location-panel";
import { useBuyerLocation } from "./use-buyer-location";

const PROVINCE_OPTIONS = [
  { value: "", label: "Tất cả khu vực" },
  ...provinces.map((p) => ({ value: p.name, label: p.name })),
];

export function HeaderLocation() {
  const { selectedProvince, setSelectedProvince, router } = useMarketplace();
  const { origin, originLabel } = useBuyerLocation();
  const [open, setOpen] = useState(false);
  const provinceSelectId = useId();
  const label = selectedProvince || (origin ? "Vị trí của bạn" : "Chọn khu vực");
  return <>
    <button type="button" className="location" onClick={() => setOpen(true)} title={selectedProvince || originLabel} aria-haspopup="dialog">
      <MapPin size={17} /><span>{label.replace("Thành phố ", "TP. ")}</span><ChevronDown size={13} />
    </button>
    {open && <Modal title="Chọn vị trí tìm cửa hàng" className="location-dialog" onClose={() => setOpen(false)}>
      <p className="location-dialog-intro">Chọn tỉnh/thành để lọc cửa hàng. Dùng GPS hoặc địa chỉ đã lưu để xem khoảng cách và tìm cửa hàng gần nhất.</p>
      <div className="field">
        <label htmlFor={provinceSelectId}>Tỉnh / thành phố</label>
        <SearchableSelect
          id={provinceSelectId}
          value={selectedProvince}
          options={PROVINCE_OPTIONS}
          placeholder="Tất cả khu vực"
          searchPlaceholder="Tìm tỉnh / thành phố…"
          onChange={setSelectedProvince}
        />
      </div>
      <BuyerLocationPanel />
      <div className="toolbar location-dialog-actions"><button type="button" className="primary" onClick={() => { setOpen(false); router.push("/cua-hang"); }}>Xem cửa hàng phù hợp</button></div>
    </Modal>}
  </>;
}
