"use client";

import { useEffect, useState, useId } from "react";
import type { Province, Ward } from "@stillgood/shared/address-geocoding";

import { SearchableSelect } from "../../components/ui/searchable-select";

export type { Province, Ward };

type Props = {
  initialDetail?: string;
  initialProvinceCode?: string;
  initialWardCode?: string;
  /** Optional controlled values for synchronized parent forms */
  provinceCode?: string;
  wardCode?: string;
  detail?: string;
  onProvinceChange?: (code: string) => void;
  onWardChange?: (code: string) => void;
  onDetailChange?: (detail: string) => void;
  /** Field-level guidance hints (e.g. for missing house number or unmapped ward) */
  fieldHints?: {
    detail?: string;
    ward?: string;
    province?: string;
  };
  /** Fires whenever the composed address changes, so a sibling map picker
   * can search it automatically instead of the seller retyping it. */
  onAddressChange?: (address: string) => void;
};

// Vietnam's 2025 reform dropped the district level: address selection is
// just Tỉnh/Thành phố -> Phường/Xã (34 provinces, ~3321 wards/communes,
// bundled from https://github.com/phucanhle/vn-xaphuong-2025). Composes the
// free-text street detail + chosen ward + province into the single
// "diaChi" string the backend stores (CuaHang.DiaChi has no structured
// province/ward columns of its own).
// Data loads lazily (~150 KB) so it's not in every page's initial bundle —
// only the onboarding wizard that actually needs it pays for it.
export function ProvinceWardPicker({
  initialDetail = "",
  initialProvinceCode = "",
  initialWardCode = "",
  provinceCode: controlledProvinceCode,
  wardCode: controlledWardCode,
  detail: controlledDetail,
  onProvinceChange,
  onWardChange,
  onDetailChange,
  fieldHints,
  onAddressChange,
}: Props) {
  const pickerId = useId();
  const isControlled = controlledProvinceCode !== undefined;

  const [provinces, setProvinces] = useState<Province[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [internalProvinceCode, setInternalProvinceCode] =
    useState(initialProvinceCode);
  const [internalWardCode, setInternalWardCode] = useState(initialWardCode);
  const [internalDetail, setInternalDetail] = useState(initialDetail);

  const activeProvinceCode = isControlled
    ? controlledProvinceCode
    : internalProvinceCode;
  const activeWardCode = isControlled
    ? (controlledWardCode ?? "")
    : internalWardCode;
  const activeDetail = isControlled ? (controlledDetail ?? "") : internalDetail;

  useEffect(() => {
    let alive = true;
    import("../../data/vietnam-provinces.json")
      .then((mod) => {
        if (alive) setProvinces(mod.default as Province[]);
      })
      .catch(() => {
        if (alive)
          setLoadError(
            "Không tải được danh sách Tỉnh/Thành phố. Vui lòng tải lại trang.",
          );
      });
    return () => {
      alive = false;
    };
  }, []);

  const province = provinces?.find((p) => p.code === activeProvinceCode);
  const ward = province?.wards.find((w) => w.code === activeWardCode);
  const composed = [activeDetail.trim(), ward?.name, province?.name]
    .filter(Boolean)
    .join(", ");

  useEffect(() => {
    onAddressChange?.(composed);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only notify on the composed string itself; `onAddressChange` identity isn't expected to be stable across renders.
  }, [composed]);

  function handleProvinceChange(code: string) {
    if (!isControlled) {
      setInternalProvinceCode(code);
      setInternalWardCode("");
    }
    onProvinceChange?.(code);
  }

  function handleWardChange(code: string) {
    if (!isControlled) {
      setInternalWardCode(code);
    }
    onWardChange?.(code);
  }

  function handleDetailChange(val: string) {
    if (!isControlled) {
      setInternalDetail(val);
    }
    onDetailChange?.(val);
  }

  return (
    <div className="province-ward-picker">
      <div className="form-grid">
        <div className="field">
          <label htmlFor={`${pickerId}-province`}>Tỉnh/Thành phố</label>
          <SearchableSelect
            id={`${pickerId}-province`}
            value={activeProvinceCode}
            options={(provinces ?? []).map((province) => ({
              value: province.code,
              label: province.name,
            }))}
            disabled={!provinces}
            onChange={handleProvinceChange}
            placeholder={provinces ? "Chọn Tỉnh/Thành phố" : "Đang tải…"}
            searchPlaceholder="Tìm tỉnh/thành phố…"
          />
          {fieldHints?.province && (
            <span className="field-hint" role="status">
              {fieldHints.province}
            </span>
          )}
        </div>
        <div className="field">
          <label htmlFor={`${pickerId}-ward`}>Phường/Xã</label>
          <SearchableSelect
            id={`${pickerId}-ward`}
            value={activeWardCode}
            options={(province?.wards ?? []).map((ward) => ({
              value: ward.code,
              label: ward.name,
            }))}
            disabled={!province}
            onChange={handleWardChange}
            placeholder={
              province ? "Chọn Phường/Xã" : "Chọn Tỉnh/Thành phố trước"
            }
            searchPlaceholder="Tìm phường/xã…"
          />
          {fieldHints?.ward && (
            <span className="field-hint" role="status">
              {fieldHints.ward}
            </span>
          )}
        </div>
      </div>
      <label className="field">
        Địa chỉ chi tiết
        <input
          value={activeDetail}
          onChange={(e) => handleDetailChange(e.target.value)}
          placeholder="Số nhà, tên đường…"
        />
        {fieldHints?.detail && (
          <span className="field-hint" role="status">
            {fieldHints.detail}
          </span>
        )}
      </label>
      {loadError && (
        <p className="warning" role="alert">
          {loadError}
        </p>
      )}
      <input type="hidden" name="businessAddress" value={composed} />
      <input type="hidden" name="diaChi" value={composed} />
      <input type="hidden" name="provinceCode" value={activeProvinceCode} />
      <input type="hidden" name="wardCode" value={activeWardCode} />
    </div>
  );
}
