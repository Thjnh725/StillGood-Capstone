"use client";
import { Check } from "lucide-react";
import { useState } from "react";
import { Field } from "../../components/ui/field";
import { Modal } from "../../components/ui/modal";
import { num, str } from "../../lib/api";
import { useMarketplace } from "./marketplace-provider";
import { AddressModalForm } from "../account/address-modal-form";

const NEW_CATEGORY = "__new__";

export function EditDialog() {
  const {
    modal,
    setModal,
    saveModal,
    sellerStore,
    sellerStores,
    editingStoreId,
    setEditingStoreId,
    addresses,
    categoryRows,
    newLotProductId,
    sellerProducts,
    error,
    fieldErrors,
    setFieldErrors,
    busy,
  } = useMarketplace();
  const [addingCategory, setAddingCategory] = useState(false);
  const defaultLotUnit = str(
    sellerProducts.find((p) => num(p.maSanPham) === newLotProductId)?.donViTinh,
  );
  const today = new Date().toISOString().slice(0, 10);
  const editingStore = sellerStores.find((s) => s.id === editingStoreId);
  return (
    modal && (
      <Modal
        title={
          {
            address: "Thêm địa chỉ nhận hàng",
            store: editingStore ? "Sửa và gửi lại cửa hàng" : "Tạo cửa hàng",
            product: "Thêm sản phẩm",
            lot: "Nhập lô hàng",
            password: "Đổi mật khẩu",
          }[modal]
        }
        wide={modal === "address"}
        onClose={() => {
          setEditingStoreId(0);
          setModal(null);
          setFieldErrors({});
        }}
      >
        <form onSubmit={saveModal} noValidate>
          {modal === "address" && (
            <AddressModalForm
              addressesCount={addresses.length}
              externalErrors={fieldErrors}
              onClearFieldError={(field) =>
                setFieldErrors((prev) => {
                  if (!prev[field]) return prev;
                  const next = { ...prev };
                  delete next[field];
                  return next;
                })
              }
            />
          )}
          {modal === "store" && (
            <>
              {editingStore?.rejectionReason && (
                <p className="warning" role="alert">
                  Lần trước bị từ chối · Lý do: {editingStore.rejectionReason}
                </p>
              )}
              <Field
                label="Tên cửa hàng"
                name="tenCuaHang"
                value={editingStore?.name}
                error={fieldErrors.tenCuaHang}
              />
              <Field
                label="Địa chỉ"
                name="diaChi"
                value={editingStore?.address}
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
              <label className="field product-image-picker">
                Ảnh đại diện cửa hàng
                <input
                  name="storeImageFile"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                />
                <span className="small">
                  {editingStore?.image
                    ? "Bỏ trống để giữ ảnh hiện tại. "
                    : "Không bắt buộc. "}
                  JPEG, PNG hoặc WebP, tối đa 10 MB.
                </span>
              </label>
              <label className="field product-image-picker">
                Ảnh giấy phép kinh doanh
                <input
                  name="licenseImageFile"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required={!editingStore?.licenseImage}
                />
                <span className="small">
                  {editingStore?.licenseImage
                    ? "Bỏ trống để giữ ảnh hiện tại. "
                    : "Bắt buộc để Admin phê duyệt cửa hàng. "}
                  JPEG, PNG hoặc WebP, tối đa 10 MB.
                </span>
                {fieldErrors.licenseImage && (
                  <span className="field-error" role="alert">
                    {fieldErrors.licenseImage}
                  </span>
                )}
              </label>
            </>
          )}
          {modal === "product" && (
            <>
              <input type="hidden" name="maCuaHang" value={sellerStore} />
              <Field
                label="Tên sản phẩm"
                name="tenSanPham"
                error={fieldErrors.tenSanPham}
              />
              <label className="field">
                Danh mục <span className="field-required-asterisk">*</span>
                <select
                  name="maDanhMuc"
                  required
                  defaultValue=""
                  aria-invalid={!!fieldErrors.maDanhMuc}
                  onChange={(e) =>
                    setAddingCategory(e.target.value === NEW_CATEGORY)
                  }
                >
                  <option value="">
                    {categoryRows.length
                      ? "Chọn danh mục"
                      : "Đang tải danh mục…"}
                  </option>
                  {categoryRows.map((c) => (
                    <option key={num(c.maDanhMuc)} value={num(c.maDanhMuc)}>
                      {str(c.tenDanhMuc)}
                    </option>
                  ))}
                  <option value={NEW_CATEGORY}>
                    + Thêm danh mục mới cho cửa hàng
                  </option>
                </select>
                {fieldErrors.maDanhMuc && (
                  <span className="field-error" role="alert">
                    {fieldErrors.maDanhMuc}
                  </span>
                )}
              </label>
              {addingCategory && (
                <Field
                  label="Tên danh mục mới"
                  name="tenDanhMucMoi"
                  error={fieldErrors.tenDanhMucMoi}
                />
              )}
              <div className="form-grid">
                <Field
                  label="Giá gốc (đ)"
                  name="giaGoc"
                  type="number"
                  step={1}
                  title="Giá phải là số nguyên, không có phần thập phân."
                  error={fieldErrors.giaGoc}
                />
                <Field
                  label="Đơn vị tính"
                  name="donViTinh"
                  error={fieldErrors.donViTinh}
                />
              </div>
              <Field label="Thương hiệu" name="thuongHieu" required={false} />
              <Field
                label="Mô tả"
                name="moTa"
                required={false}
                multiline
                rows={5}
                maxLength={4000}
              />
              <label className="field product-image-picker">
                Ảnh sản phẩm <span className="field-required-asterisk">*</span>
                <input
                  name="imageFile"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  required
                  aria-invalid={!!fieldErrors.image}
                />
                <span className="small">
                  Chọn ảnh từ máy. Ảnh sẽ được tải lên Cloudinary khi lưu sản
                  phẩm (JPEG, PNG hoặc WebP, tối đa 10 MB).
                </span>
                {fieldErrors.image && (
                  <span className="field-error" role="alert">
                    {fieldErrors.image}
                  </span>
                )}
              </label>
              <p className="small">
                Sản phẩm mới được kích hoạt ngay. Hãy nhập lô hàng để sản phẩm
                có giá bán và có thể được thêm vào giỏ hàng.
              </p>
            </>
          )}
          {modal === "lot" && (
            <>
              <label className="field">
                Sản phẩm <span className="field-required-asterisk">*</span>
                <select
                  name="maSanPham"
                  required
                  defaultValue={newLotProductId || ""}
                  aria-invalid={!!fieldErrors.maSanPham}
                >
                  <option value="">Chọn sản phẩm</option>
                  {sellerProducts
                    .filter((p) => num(p.maCuaHang) === sellerStore)
                    .map((p) => (
                      <option key={num(p.maSanPham)} value={num(p.maSanPham)}>
                        {str(p.tenSanPham)}
                      </option>
                    ))}
                </select>
                {fieldErrors.maSanPham && (
                  <span className="field-error" role="alert">
                    {fieldErrors.maSanPham}
                  </span>
                )}
              </label>
              <div className="form-grid">
                <Field label="Mã lô hàng" name="maLoCuaNguoiBan" required={false} />
                <Field
                  label="Đơn vị tính"
                  name="donViTinh"
                  required={false}
                  value={defaultLotUnit || undefined}
                  title="Đơn vị bán của lô hàng, ví dụ: kg, hộp, chai."
                />
              </div>
              <div className="form-grid">
                <Field
                  label="Ngày sản xuất"
                  name="ngaySanXuat"
                  type="date"
                  required={false}
                  max={today}
                  title="Không được chọn ngày trong tương lai."
                  error={fieldErrors.ngaySanXuat}
                />
                <Field
                  label="Hạn sử dụng"
                  name="hanSuDung"
                  type="datetime-local"
                  error={fieldErrors.hanSuDung}
                />
              </div>
              <Field
                label="Số lượng nhập kho"
                name="soLuongNhap"
                type="number"
                error={fieldErrors.soLuongNhap}
              />
              <div className="form-grid">
                <Field
                  label="Mức giảm tối thiểu (%)"
                  name="phanTramGiamToiThieu"
                  type="number"
                  required={false}
                  error={fieldErrors.phanTramGiamToiThieu}
                />
                <Field
                  label="Mức giảm tối đa (%)"
                  name="phanTramGiamToiDa"
                  type="number"
                  required={false}
                  error={fieldErrors.phanTramGiamToiDa}
                />
              </div>
            </>
          )}
          {modal === "password" && (
            <>
              <Field
                label="Mật khẩu hiện tại"
                name="oldPassword"
                type="password"
                error={fieldErrors.oldPassword || fieldErrors.currentPassword}
              />
              <Field
                label="Mật khẩu mới"
                name="newPassword"
                type="password"
                error={fieldErrors.newPassword}
              />
              <Field
                label="Xác nhận mật khẩu mới"
                name="confirmPassword"
                type="password"
                error={fieldErrors.confirmPassword}
              />
            </>
          )}
          {error && (
            <p className="warning" role="alert">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy ? "Đang lưu…" : "Lưu thông tin"}
            <Check size={17} />
          </button>
        </form>
      </Modal>
    )
  );
}
