"use client";

import {
  useState,
  useRef,
  useEffect,
  type ChangeEvent,
  type FocusEvent,
} from "react";
import { Field } from "../../components/ui/field";
import { ProvinceWardPicker } from "./province-ward-picker";
import { AddressMapPicker } from "./address-map-picker";
import type { Coordinates } from "../stores/store-discovery";
import type { NormalizedAddress } from "../../lib/address-geocoding";
import {
  validateRecipientName,
  validatePhoneNumber,
} from "../../lib/address-validation";

type Props = {
  addressesCount: number;
  externalErrors?: Record<string, string>;
  onClearFieldError?: (field: string) => void;
};

export function AddressModalForm({
  addressesCount,
  externalErrors = {},
  onClearFieldError,
}: Props) {
  const [tenNguoiNhan, setTenNguoiNhan] = useState("");
  const [sdt, setSdt] = useState("");
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  const [provinceCode, setProvinceCode] = useState("");
  const [wardCode, setWardCode] = useState("");
  const [detail, setDetail] = useState("");
  const [point, setPoint] = useState<Coordinates | null>(null);
  const [addressQuery, setAddressQuery] = useState("");
  const [fieldHints, setFieldHints] = useState<{
    detail?: string;
    ward?: string;
    province?: string;
  }>({});

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  // Auto-focus the first invalid field when external (submit / API) errors are populated
  useEffect(() => {
    if (externalErrors.tenNguoiNhan && nameInputRef.current) {
      nameInputRef.current.focus();
    } else if (externalErrors.sdt && phoneInputRef.current) {
      phoneInputRef.current.focus();
    }
  }, [externalErrors]);

  function handleNameBlur(e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) {
    const error = validateRecipientName(e.target.value);
    setLocalErrors((prev) => {
      const next = { ...prev };
      if (error) next.tenNguoiNhan = error;
      else delete next.tenNguoiNhan;
      return next;
    });
  }

  function handleNameChange(
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    const val = e.target.value;
    setTenNguoiNhan(val);
    onClearFieldError?.("tenNguoiNhan");

    // If an error is currently visible, revalidate to clear it when valid
    if (localErrors.tenNguoiNhan || externalErrors.tenNguoiNhan) {
      const error = validateRecipientName(val);
      setLocalErrors((prev) => {
        const next = { ...prev };
        if (error) next.tenNguoiNhan = error;
        else delete next.tenNguoiNhan;
        return next;
      });
    }
  }

  function handlePhoneBlur(
    e: FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    const error = validatePhoneNumber(e.target.value);
    setLocalErrors((prev) => {
      const next = { ...prev };
      if (error) next.sdt = error;
      else delete next.sdt;
      return next;
    });
  }

  function handlePhoneChange(
    e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) {
    const val = e.target.value;
    setSdt(val);
    onClearFieldError?.("sdt");

    // If an error is currently visible, revalidate to clear it when valid
    if (localErrors.sdt || externalErrors.sdt) {
      const error = validatePhoneNumber(val);
      setLocalErrors((prev) => {
        const next = { ...prev };
        if (error) next.sdt = error;
        else delete next.sdt;
        return next;
      });
    }
  }

  function handleAddressResolved(
    resolved: NormalizedAddress,
    coords: Coordinates,
  ) {
    setPoint(coords);

    if (resolved.provinceCode) {
      setProvinceCode(resolved.provinceCode);
    }

    if (resolved.wardCode) {
      setWardCode(resolved.wardCode);
      setFieldHints((h) => ({ ...h, ward: undefined }));
    } else if (resolved.provinceCode) {
      setWardCode("");
      setFieldHints((h) => ({
        ...h,
        ward: "Chưa khớp Phường/Xã tự động. Vui lòng chọn từ danh sách.",
      }));
    }

    if (resolved.detail) {
      setDetail(resolved.detail);
      if (!resolved.hasHouseNumber) {
        setFieldHints((h) => ({
          ...h,
          detail: "Đã điền tên đường từ GPS. Vui lòng bổ sung số nhà nếu có.",
        }));
      } else {
        setFieldHints((h) => ({ ...h, detail: undefined }));
      }
    } else {
      setFieldHints((h) => ({
        ...h,
        detail: "Vui lòng nhập số nhà, tên đường.",
      }));
    }
  }

  function handleProvinceChange(code: string) {
    setProvinceCode(code);
    setWardCode("");
    // Per requirement 4.C: do not keep old coordinates as matching a newly chosen province
    setPoint(null);
    setFieldHints((h) => ({ ...h, ward: undefined }));
  }

  function handleWardChange(code: string) {
    setWardCode(code);
    setPoint(null);
    setFieldHints((h) => ({ ...h, ward: undefined }));
  }

  function handleDetailChange(text: string) {
    setDetail(text);
    setPoint(null);
    setFieldHints((h) => ({ ...h, detail: undefined }));
  }

  const nameError = localErrors.tenNguoiNhan || externalErrors.tenNguoiNhan;
  const phoneError = localErrors.sdt || externalErrors.sdt;

  return (
    <div className="address-modal-form">
      <Field
        label="Tên người nhận"
        name="tenNguoiNhan"
        required
        value={tenNguoiNhan}
        error={nameError}
        inputRef={nameInputRef}
        onChange={handleNameChange}
        onBlur={handleNameBlur}
      />
      <Field
        label="Số điện thoại"
        name="sdt"
        type="tel"
        required
        value={sdt}
        error={phoneError}
        inputRef={phoneInputRef}
        onChange={handlePhoneChange}
        onBlur={handlePhoneBlur}
      />

      <ProvinceWardPicker
        provinceCode={provinceCode}
        wardCode={wardCode}
        detail={detail}
        onProvinceChange={handleProvinceChange}
        onWardChange={handleWardChange}
        onDetailChange={handleDetailChange}
        fieldHints={fieldHints}
        onAddressChange={setAddressQuery}
      />

      <AddressMapPicker
        point={point}
        onChange={setPoint}
        addressQuery={addressQuery}
        onAddressResolved={handleAddressResolved}
      />

      <label className="field checkbox-field">
        <span className="checkbox-row">
          <input
            type="checkbox"
            name="macDinh"
            defaultChecked={addressesCount === 0}
          />
          Đặt làm địa chỉ mặc định
        </span>
      </label>
    </div>
  );
}
