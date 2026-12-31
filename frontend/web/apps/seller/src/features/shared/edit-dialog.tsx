"use client";
import { Check } from "lucide-react";
import { useState } from "react";
import { Field } from "../../components/ui/field";
import { ImagePreviewField } from "../../components/ui/image-preview-field";
import { Modal } from "../../components/ui/modal";
import { useMarketplace } from "./marketplace-provider";
import { StoreMapPicker } from "../stores/store-map-picker";
import { coordinates, type Coordinates } from "../stores/store-discovery";
import type { Store } from "../../lib/api";
import type { NormalizedAddress } from "@stillgood/shared/address-geocoding";

function StoreForm({
  editingStore,
  fieldErrors,
}: {
  editingStore?: Store;
  fieldErrors: Record<string, string>;
}) {
  const [address, setAddress] = useState(editingStore?.address ?? "");
  const [point, setPoint] = useState<Coordinates | null>(
    coordinates(editingStore?.latitude, editingStore?.longitude),
  );

  function handleAddressResolved(
    resolved: NormalizedAddress,
    coords: Coordinates,
  ) {
    setPoint(coords);
    const full =
      [resolved.detail, resolved.wardName, resolved.provinceName]
        .filter(Boolean)
        .join(", ") || resolved.rawDisplayName;
    if (full) {
      setAddress(full);
    }
  }

  return (
    <>
      {editingStore?.rejectionReason && (
        <p className="warning" role="alert">
          Lần trước bị từ chối · Lý do: {editingStore.rejectionReason}
        </p>
      )}
      <fieldset className="form-section">
        <legend>Thông tin cửa hàng</legend>
        <Field
          label="Tên cửa hàng"
          name="tenCuaHang"
          value={editingStore?.name}
          error={fieldErrors.tenCuaHang}
        />
        <Field
          label="Địa chỉ"
          name="diaChi"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          error={fieldErrors.diaChi}
        />
        <Field
          label="Mã số thuế"
          name="maSoThue"
          value={editingStore?.taxCode}
          error={fieldErrors.maSoThue}
        />
        <Field
          label="Mô tả"
          name="moTa"
          required={false}
          value={editingStore?.description}
        />
        <div className="form-grid">
          <Field
            label="Hotline"
            name="hotline"
            required={false}
            value={editingStore?.hotline}
            title="Số điện thoại hiển thị cho khách đến nhận hàng."
          />
          <Field
            label="Giờ làm việc"
            name="gioLamViec"
            required={false}
            value={editingStore?.hours}
            title="Ví dụ: 08:00 - 21:00, Thứ 2 - Chủ nhật"
          />
        </div>
      </fieldset>
      <fieldset className="form-section">
        <legend>Vị trí nhận hàng</legend>
        <StoreMapPicker
          initial={coordinates(editingStore?.latitude, editingStore?.longitude)}
          activePoint={point}
          onChange={setPoint}
          addressQuery={address}
          onAddressResolved={handleAddressResolved}
        />
      </fieldset>
      <fieldset className="form-section">
        <legend>Hình ảnh và giấy tờ</legend>
        <ImagePreviewField
          label="Ảnh đại diện cửa hàng"
          name="storeImageFile"
          accept="image/jpeg,image/png,image/webp"
          initialUrl={editingStore?.image}
          hint={
            editingStore?.image
              ? "Bỏ trống để giữ ảnh hiện tại. JPEG, PNG hoặc WebP, tối đa 10 MB."
              : "Không bắt buộc. JPEG, PNG hoặc WebP, tối đa 10 MB."
          }
        />
        <ImagePreviewField
          label="Ảnh giấy phép kinh doanh"
          name="licenseImageFile"
          accept="image/jpeg,image/png,image/webp"
          initialUrl={editingStore?.licenseImage}
          required={!editingStore?.licenseImage}
          hint={
            editingStore?.licenseImage
              ? "Bỏ trống để giữ ảnh hiện tại. JPEG, PNG hoặc WebP, tối đa 10 MB."
              : "Bắt buộc để Admin phê duyệt cửa hàng. JPEG, PNG hoặc WebP, tối đa 10 MB."
          }
          error={fieldErrors.licenseImage}
        />
      </fieldset>
    </>
  );
}

// Seller-app fork of the buyer app's EditDialog: drops the "address" modal
// branch (buyer delivery addresses aren't a seller-app concern). "product"/
// "lot" moved out to ProductLotFormPage as full-page forms instead of
// popups; this dialog now only handles the small store/password forms.
export function EditDialog() {
  const {
    modal,
    setModal,
    saveModal,
    sellerStores,
    editingStoreId,
    setEditingStoreId,
    error,
    fieldErrors,
    busy,
  } = useMarketplace();
  const editingStore = sellerStores.find((s) => s.id === editingStoreId);
  return (
    (modal === "store" || modal === "password") && (
      <Modal
        title={
          {
            store: editingStore ? "Sửa và gửi lại cửa hàng" : "Tạo cửa hàng",
            password: "Đổi mật khẩu",
          }[modal]
        }
        onClose={() => {
          setEditingStoreId(0);
          setModal(null);
        }}
      >
        <form onSubmit={saveModal}>
          {modal === "store" && (
            <StoreForm editingStore={editingStore} fieldErrors={fieldErrors} />
          )}
          {modal === "password" && (
            <>
              <Field
                label="Mật khẩu hiện tại"
                name="oldPassword"
                type="password"
              />
              <Field label="Mật khẩu mới" name="newPassword" type="password" />
              <Field
                label="Xác nhận mật khẩu mới"
                name="confirmPassword"
                type="password"
              />
            </>
          )}
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => {
                setEditingStoreId(0);
                setModal(null);
              }}
            >
              Hủy
            </button>
            <button className="primary" disabled={busy}>
              {busy ? "Đang lưu…" : "Lưu thông tin"}
              <Check size={17} />
            </button>
          </div>
        </form>
      </Modal>
    )
  );
}
