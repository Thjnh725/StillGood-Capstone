"use client";
import { Check, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Field } from "../../components/ui/field";
import { ImagePreviewField } from "../../components/ui/image-preview-field";
import { num, resolveImageUrl, str } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
import { lotDateErrors } from "./lot-date-validation";
import { VnDateInput } from "./vn-date-input";
import { VnDateTimeInput } from "./vn-date-time-input";
import { ProductUnitField } from "./product-unit-field";

// Dedicated in-dashboard replacement for the product/lot popups: item #1 of
// the seller UI refactor calls for a page or full-height block instead of a
// modal that covers the screen. Renders inside SellerPage's content area
// (sidebar/header stay visible), so opening it feels like switching tabs
// rather than leaving the dashboard — SellerPage shows the title/back action
// in its own header bar when this is open.
const NEW_CATEGORY = "__new__";

function LotDateFields({ today, fieldErrors }: { today: string; fieldErrors: Record<string, string> }) {
  const [mfg, setMfg] = useState("");
  const [exp, setExp] = useState("");
  const errors = lotDateErrors(mfg, exp);
  return (
    <div className="form-grid">
      {([
        { name: "ngaySanXuat", label: "Ngày sản xuất", value: mfg, change: setMfg, required: false },
        { name: "hanSuDung", label: "Hạn sử dụng", value: exp, change: setExp, required: true },
      ] as const).map((field) => {
        const message = errors[field.name] || fieldErrors[field.name];
        const id = `lot-${field.name}`;
        return (
          <div className={message ? "field field-invalid" : "field"} key={field.name}>
            {!field.required && <label htmlFor={id} className="field-label-text">
              {field.label}
              {field.required ? <span className="field-required-asterisk"> *</span> : <span className="field-optional-badge"> (Không bắt buộc)</span>}
            </label>}
            {field.required ? <>
              <VnDateTimeInput value={field.value} onChange={field.change} error={message} />
            </> : <>
              <VnDateInput id={id} label={field.label} value={field.value} onChange={field.change} max={today} />
              <input type="hidden" name={field.name} value={field.value} />
            </>}
            {!field.required && message && <span id={`${id}-error`} className="field-error" role="alert">{message}</span>}
          </div>
        );
      })}
    </div>
  );
}

export function ProductLotFormPage() {
  const {
    modal,
    setModal,
    saveModal,
    sellerStore,
    categoryRows,
    newLotProductId,
    setNewLotProductId,
    sellerProducts,
    editingProductId,
    setEditingProductId,
    lots,
    error,
    fieldErrors,
    busy,
    goBack,
  } = useMarketplace();
  const [addingCategory, setAddingCategory] = useState(false);
  const [minDiscount, setMinDiscount] = useState("");
  const [maxDiscount, setMaxDiscount] = useState("");
  const [fixedPrice, setFixedPrice] = useState("");
  const [fixedPercent, setFixedPercent] = useState("");
  const discountError = minDiscount !== "" && maxDiscount !== "" && Number(minDiscount) > Number(maxDiscount)
    ? "Mức giảm tối đa phải lớn hơn hoặc bằng mức giảm tối thiểu." : undefined;
  function discountInput(value: string, previous: string) {
    return /^\d*$/.test(value) ? value.replace(/^0+(?=\d)/, "") : previous;
  }
  const [removedExtraImages, setRemovedExtraImages] = useState<string[]>([]);
  if (modal !== "product" && modal !== "lot") return null;

  const editingProduct = sellerProducts.find(
    (p) => num(p.maSanPham) === editingProductId,
  );
  const existingExtraImages = (
    Array.isArray(editingProduct?.anhPhu)
      ? (editingProduct.anhPhu as unknown[]).map((x) => str(x))
      : []
  ).filter((url) => url && !removedExtraImages.includes(url));
  const productHasLots =
    !!editingProduct &&
    lots.some((l) => num(l.maSanPham) === num(editingProduct.maSanPham));
  const lotProduct = sellerProducts.find(
    (p) => num(p.maSanPham) === newLotProductId,
  );
  const basePrice = num(lotProduct?.giaGoc);
  const manualPricing = fixedPrice !== "" || fixedPercent !== "";
  function changeFixedPercent(value: string) {
    setFixedPercent(value);
    const percent = Number(value);
    setFixedPrice(value !== "" && percent >= 0 && percent <= 100 && basePrice > 0
      ? String(Math.round(basePrice * (100 - percent) / 100)) : "");
  }
  function changeFixedPrice(value: string) {
    setFixedPrice(value);
    setFixedPercent(value !== "" && Number(value) >= 0 && Number(value) <= basePrice && basePrice > 0
      ? String(Math.round((1 - Number(value) / basePrice) * 10000) / 100) : "");
  }
  const today = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

  function close() {
    setEditingProductId(0);
    setNewLotProductId(0);
    setModal(null);
  }

  return (
    <form
      key={`${modal}-${editingProductId}`}
      className="full-page-form-body"
      onSubmit={saveModal}
    >
      {modal === "product" && (
        <>
          <input type="hidden" name="maCuaHang" value={sellerStore} />
          <fieldset className="form-section">
            <legend>Thông tin cơ bản</legend>
            <Field
              label="Tên sản phẩm"
              name="tenSanPham"
              defaultValue={str(editingProduct?.tenSanPham)}
            />
            <label className="field">
              Danh mục
              <select
                name="maDanhMuc"
                required
                defaultValue={str(editingProduct?.maDanhMuc) || ""}
                onChange={(e) =>
                  setAddingCategory(e.target.value === NEW_CATEGORY)
                }
              >
                <option value="">
                  {categoryRows.length ? "Chọn danh mục" : "Đang tải danh mục…"}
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
            </label>
            {addingCategory && (
              <Field label="Tên danh mục mới" name="tenDanhMucMoi" />
            )}
          </fieldset>
          <fieldset className="form-section">
            <legend>Giá và đơn vị</legend>
            <div className="form-grid">
              <Field
                label="Giá gốc (đ)"
                name="giaGoc"
                type="number"
                step={1}
                defaultValue={str(editingProduct?.giaGoc)}
                readOnly={productHasLots}
                title={
                  productHasLots
                    ? "Không thể đổi giá gốc khi sản phẩm đã có lô hàng."
                    : "Giá phải là số nguyên, không có phần thập phân."
                }
              />
              <ProductUnitField key={`unit-${editingProductId}`} defaultValue={str(editingProduct?.donViTinh)} />
            </div>
            {productHasLots && (
              <p className="small">
                Sản phẩm đã có lô hàng nên không thể đổi giá gốc ở đây.
              </p>
            )}
            <div className="form-grid">
              <Field
                label="Thương hiệu"
                name="thuongHieu"
                required={false}
                defaultValue={str(editingProduct?.thuongHieu)}
              />
              <Field
                label="Khối lượng ước tính (gram)"
                name="trongLuongGram"
                type="number"
                required={false}
                defaultValue={str(editingProduct?.trongLuongGram)}
                title="Dùng để ước tính phí giao hàng cho người mua. Bỏ trống nếu chưa rõ."
              />
            </div>
          </fieldset>
          <fieldset className="form-section">
            <legend>Mô tả và hình ảnh</legend>
            <Field
              label="Mô tả"
              name="moTa"
              required={false}
              multiline
              rows={5}
              maxLength={4000}
              defaultValue={str(editingProduct?.moTa)}
            />
            <ImagePreviewField
              label="Ảnh bìa sản phẩm"
              name="imageFile"
              accept="image/jpeg,image/png,image/webp"
              initialUrl={str(editingProduct?.hinhAnh) || null}
              required={!editingProduct?.hinhAnh}

            />
            <input
              type="hidden"
              name="anhPhuGiu"
              value={existingExtraImages.join(",")}
            />
            {!!existingExtraImages.length && (
              <div className="extra-image-section" style={{ marginTop: 12 }}>
                <span className="field-label-text">Ảnh phụ hiện có ({existingExtraImages.length}/5):</span>
                <div className="extra-image-gallery" style={{ marginTop: 6 }}>
                  {existingExtraImages.map((url) => (
                    <div className="extra-image-item" key={url}>
                      <img src={resolveImageUrl(url)} alt="Ảnh phụ sản phẩm" />
                      <button
                        type="button"
                        className="icon-button"
                        aria-label="Xóa ảnh này"
                        onClick={() =>
                          setRemovedExtraImages((old) => [...old, url])
                        }
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

          </fieldset>
          {!editingProductId && (
            <p className="form-hint">
              Sản phẩm mới được kích hoạt ngay. Hãy nhập lô hàng để sản phẩm có
              giá bán và có thể được thêm vào giỏ hàng.
            </p>
          )}
        </>
      )}
      {modal === "lot" && (
        <>
          <fieldset className="form-section">
            <legend>Thông tin lô</legend>
            <label className="field">
              Sản phẩm
              <select
                name="maSanPham"
                required
                defaultValue={newLotProductId || ""}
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
            </label>
            <div className="form-grid">
              <Field label="Mã lô của cửa hàng" name="maLoCuaNguoiBan" />
              <Field
                label="Đơn vị tính"
                name="donViTinh"
                key={newLotProductId}
                defaultValue={str(lotProduct?.donViTinh) || undefined}
                title="Đơn vị tính của lô hàng, ví dụ kg, hộp, chai."
              />
            </div>
          </fieldset>
          <fieldset className="form-section">
            <legend>Ngày tháng và số lượng</legend>
            <LotDateFields today={today} fieldErrors={fieldErrors} />
            <div className="form-grid">
              <Field label="Số lượng nhập" name="soLuongNhap" type="number" />
            </div>
          </fieldset>
          <fieldset className="form-section">
            <legend>Giá bán cận date</legend>
            <p className="small">
              Để trống hai ô cố định để dùng giảm giá tự động theo hạn sử dụng.
              Hoặc nhập phần trăm giảm cố định hay giá bán cố định; hai ô sẽ tự
              tính theo nhau dựa trên giá gốc sản phẩm.
            </p>
            <div className="form-grid">
              <Field
                label="Giảm giá tự động - tối thiểu (%)"
                name="phanTramGiamToiThieu"
                required={!manualPricing}
                disabled={manualPricing}
                value={minDiscount}
                pattern="[0-9]{1,3}"
                maxLength={3}
                onChange={(e) => setMinDiscount(discountInput(e.target.value, minDiscount))}
                error={manualPricing ? undefined : Number(minDiscount) > 100 ? "Mức giảm phải từ 0 đến 100%." : fieldErrors.phanTramGiamToiThieu}
                hint="Mức giảm thấp nhất, áp dụng khi lô còn xa hạn."
              />
              <Field
                label="Giảm giá tự động - tối đa (%)"
                name="phanTramGiamToiDa"
                required={!manualPricing}
                disabled={manualPricing}
                value={maxDiscount}
                pattern="[0-9]{1,3}"
                maxLength={3}
                onChange={(e) => setMaxDiscount(discountInput(e.target.value, maxDiscount))}
                error={manualPricing ? undefined : Number(maxDiscount) > 100 ? "Mức giảm phải từ 0 đến 100%." : discountError || fieldErrors.phanTramGiamToiDa}
                hint="Mức giảm cao nhất, áp dụng khi lô sát hạn."
              />
            </div>
            <div className="form-grid">
            <Field
              label="Giảm giá cố định (%)"
              name="giamGiaCoDinh"
              type="number"
              step={0.01}
              max={100}
              required={false}
              value={fixedPercent}
              onChange={(e) => changeFixedPercent(e.target.value)}
              error={fixedPercent !== "" && (Number(fixedPercent) < 0 || Number(fixedPercent) > 100) ? "Mức giảm phải từ 0 đến 100%." : undefined}
              hint="Tính trên giá gốc sản phẩm, không thay đổi theo hạn sử dụng."
            />
            <Field
              label="Giá bán cố định cho cả lô (đ)"
              name="giaBan"
              type="number"
              step={1}
              required={false}
              value={fixedPrice}
              max={basePrice}
              onChange={(e) => changeFixedPrice(e.target.value)}
              error={fixedPrice !== "" && Number(fixedPrice) > basePrice ? "Giá bán không được lớn hơn giá gốc sản phẩm." : fieldErrors.giaBan}
              hint="Bỏ trống để dùng giảm giá tự động. Nếu nhập, giá này thay thế giảm giá tự động và không được lớn hơn giá gốc sản phẩm."
              title="Bỏ trống để hệ thống tự động giảm giá theo mức % ở trên khi lô cận hạn."
            />
            </div>
          </fieldset>
        </>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
      <div className="full-page-form-actions">
        <button
          type="button"
          className="secondary"
          onClick={() => goBack(close)}
        >
          Hủy
        </button>
        <button className="primary" disabled={busy}>
          {busy ? "Đang lưu…" : "Lưu thông tin"}
          <Check size={17} />
        </button>
      </div>
    </form>
  );
}
