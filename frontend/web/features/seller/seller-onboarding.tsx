"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Info, Lock } from "lucide-react";
import { Field } from "../../components/ui/field";
import { ApplicationLoadState } from "../../components/ui/application-load-state";
import { sessionIdentity } from "../../lib/session-identity";
import { ImagePreviewField } from "../../components/ui/image-preview-field";
import { str, raw, request, type Raw } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";
export function SellerOnboarding() {
  const { session } = useMarketplace();
  const token = sessionIdentity(session);
  const [loaded, setLoaded] = useState<{
    token: string;
    application: Raw;
  } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      if (!active) return;
      active = false;
      setLoadError("Kết nối đang chậm. Vui lòng thử tải lại hồ sơ.");
      controller.abort();
    }, 20000);
    request("/api/profile", { signal: controller.signal })
      .then(async (value) => {
        const account = raw(value);
        const application = raw(account.sellerApplication);
        const saved = {
          email: account.email,
          sdt: account.sdt,
          ...application,
        };

        if (active) {
          setLoaded({ token, application: saved });
          setLoadError("");
        }
      })
      .catch((e) => {
        if (active)
          setLoadError(
            e instanceof Error
              ? e.message
              : "Không tải được hồ sơ đã lưu. Vui lòng thử lại.",
          );
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [token, retry]);
  if (loadError)
    return (
      <ApplicationLoadState
        error={loadError}
        onRetry={() => {
            setLoadError("");
            setRetry((n) => n + 1);
        }}
      />
    );
  if (!loaded || loaded.token !== token)
    return <ApplicationLoadState />;
  return <SellerOnboardingForm key={token} application={loaded.application} />;
}

function SellerOnboardingForm({ application }: { application: Raw }) {
  const savedStore = raw(application.store);
  const [legalFullName, setLegalFullName] = useState(str(application.hoVaTen));
  const {
    session,
    sellerStep,
    registerSeller,
    error,
    fieldErrors,
    profile,
    busy,
    setSellerStep,
    advanceSellerStep,
  } = useMarketplace();
  const [citizenId, setCitizenId] = useState(str(application.cccd));
  return (
    <div className="seller-onboarding">
      <div className="onboarding-header">
        <span className="eyebrow">THIẾT LẬP KÊNH NGƯỜI BÁN</span>
        <h1>
          {
            [
              "Thông tin Shop",
              "Cài đặt vận chuyển",
              "Thông tin định danh",
              "Thông tin thuế",
            ][sellerStep]
          }
        </h1>
        <p>Dùng chung tài khoản mua hàng hiện tại của bạn.</p>
      </div>
      <div className="onboarding-steps">
        {["Thông tin Shop", "Vận chuyển", "Định danh", "Thông tin thuế"].map(
          (name, index) => (
            <div
              className={index <= sellerStep ? "step active" : "step"}
              key={name}
            >
              <span>
                {index < sellerStep ? <Check size={16} /> : index + 1}
              </span>
              <b>{name}</b>
            </div>
          ),
        )}
      </div>
      <form className="onboarding-card" onSubmit={registerSeller} noValidate>
        <input
          type="hidden"
          name="existingStoreId"
          value={str(savedStore.maCuaHang)}
        />
        <input
          type="hidden"
          name="existingFrontImage"
          value={str(application.anhCCCDMatTruoc)}
        />
        <input
          type="hidden"
          name="existingBackImage"
          value={str(application.anhCCCDMatSau)}
        />
        <input
          type="hidden"
          name="existingLicenseImage"
          value={str(savedStore.hinhAnhGiayPhep)}
        />
        <input
          type="hidden"
          name="existingStoreImage"
          value={str(savedStore.hinhAnh)}
        />
        <input
          type="hidden"
          name="existingBusinessAddress"
          value={str(savedStore.diaChi)}
        />
        {error && (
          <p className="onboarding-error" role="alert">
            {error}
          </p>
        )}
        <section data-seller-step="0" hidden={sellerStep !== 0}>
          <h2>Thông tin cửa hàng</h2>
          <p className="small">Thông tin này sẽ hiển thị với người mua.</p>
          <Field
            label="Tên Shop"
            name="tenCuaHang"
            defaultValue={str(savedStore.tenCuaHang)}
            error={fieldErrors.tenCuaHang}
          />
          <Field
            label="Địa chỉ lấy hàng"
            name="businessAddress"
            defaultValue={str(savedStore.diaChi)}
            error={fieldErrors.businessAddress}
          />
          <Field
            label="Mô tả Shop"
            name="moTa"
            defaultValue={str(savedStore.moTa)}
            required={false}
          />
        </section>
        <section data-seller-step="1" hidden={sellerStep !== 1}>
          <h2>Cài đặt vận chuyển</h2>
          <p className="small">Chọn hình thức giao nhận Shop muốn hỗ trợ.</p>
          <label className="onboarding-choice">
            <input type="checkbox" defaultChecked />
            <span>
              <b>Giao hàng tiêu chuẩn</b>
              <small>Đơn vị vận chuyển đến lấy hàng tại Shop.</small>
            </span>
          </label>
          <label className="onboarding-choice">
            <input type="checkbox" defaultChecked />
            <span>
              <b>Khách đến nhận tại Shop</b>
              <small>Người mua hẹn thời gian và nhận trực tiếp.</small>
            </span>
          </label>
          {fieldErrors.shipping && (
            <span className="field-error" role="alert">
              {fieldErrors.shipping}
            </span>
          )}
        </section>
        <section data-seller-step="2" hidden={sellerStep !== 2}>
          <h2>Thông tin định danh</h2>

          <div className="identity-details-grid">
              <label className={fieldErrors.fullName ? "field field-invalid" : "field"}>
                <span>Họ và tên theo CCCD <span className="field-required-mark">*</span></span>
                <input
                  name="fullName"
                  value={legalFullName}
                  onChange={(e) => setLegalFullName(e.target.value)}
                  placeholder="Nhập đầy đủ họ tên trên CCCD"
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={100}
                  disabled={busy}
                  aria-invalid={!!fieldErrors.fullName}
                />
                {fieldErrors.fullName && <span className="field-error" role="alert">{fieldErrors.fullName}</span>}
              </label>
          <label
            className={fieldErrors.citizenId ? "field field-invalid" : "field"}
          >
            <span>
              Số Căn cước công dân (12 chữ số){" "}
              <span className="field-required-mark">*</span>
            </span>
            <input
              name="citizenId"
              value={citizenId}
              onChange={(e) => setCitizenId(e.target.value)}
              pattern="[0-9]{12}"
              minLength={12}
              maxLength={12}
              placeholder="Nhập số CCCD"
              title="Số Căn cước công dân phải gồm đúng 12 chữ số"
              required
            />
          {fieldErrors.citizenId && (
            <span className="field-error" role="alert">
              {fieldErrors.citizenId}
            </span>
          )}
          </label>
          </div>

          {/* 3. Vùng tải ảnh CCCD riêng biệt: Mặt trước & Mặt sau */}
          <div className="identity-upload-section">
            <h3 className="identity-upload-title">
              Ảnh chụp thẻ Căn cước công dân{" "}
              <span className="field-required-mark">*</span>
            </h3>

            <div className="identity-upload-grid">
              <ImagePreviewField
                label="Mặt trước CCCD"
                name="frontImage"
                accept="image/jpeg,image/png,image/webp"
                variant="card"
                required={!application.anhCCCDMatTruoc}
                error={fieldErrors.frontImage}
              />
              {Boolean(application.anhCCCDMatTruoc) && (
                <p className="small">
                  Ảnh đã được lưu. Chỉ chọn ảnh mới nếu muốn thay thế.
                </p>
              )}
              <ImagePreviewField
                label="Mặt sau CCCD"
                name="backImage"
                accept="image/jpeg,image/png,image/webp"
                variant="card"
                required={!application.anhCCCDMatSau}
                error={fieldErrors.backImage}
              />
              {Boolean(application.anhCCCDMatSau) && (
                <p className="small">
                  Ảnh đã được lưu. Chỉ chọn ảnh mới nếu muốn thay thế.
                </p>
              )}
            </div>

            {/* 4. Hướng dẫn định dạng, dung lượng và yêu cầu ảnh rõ nét */}
            <div className="identity-guidelines">
              <div className="identity-guidelines-header">
                <Info size={16} />
                <b>Quy chuẩn ảnh chụp Căn cước công dân hợp lệ:</b>
              </div>
              <ul className="identity-guidelines-list">
                <li>
                  <b>Định dạng & dung lượng:</b> Hỗ trợ tệp JPEG, PNG hoặc WebP;
                  dung lượng tối đa 10 MB mỗi ảnh.
                </li>
                <li>
                  <b>Độ rõ nét:</b> Chụp từ thẻ gốc, đủ ánh sáng, rõ ràng từng
                  chi tiết chữ và số, không bị lóa đèn flash, không mờ nhòe.
                </li>
                <li>
                  <b>Góc chụp:</b> Chụp vuông góc thấy trọn vẹn 4 góc thẻ; không
                  dùng ngón tay hoặc đồ vật che khuất thông tin hay ảnh chân
                  dung.
                </li>
                <li>
                  <b>Quy trình phê duyệt:</b> Ảnh CCCD sẽ được Ban quản trị
                  StillGood đối chiếu thủ công trước khi kích hoạt Kênh người
                  bán.
                </li>
              </ul>
            </div>
          </div>
        </section>
        <section data-seller-step="3" hidden={sellerStep !== 3}>
          <h2>Thông tin thuế</h2>
          <label className="field">
            Loại hình kinh doanh
            <select name="businessType" defaultValue="PERSONAL">
              <option value="PERSONAL">Cá nhân</option>
              <option value="HOUSEHOLD">Hộ kinh doanh</option>
              <option value="COMPANY">Công ty</option>
            </select>
          </label>
          <div className="form-grid">
            <Field
              label="Email nhận hóa đơn điện tử"
              name="email"
              type="email"
              value={str(application.email ?? profile.email)}
              error={fieldErrors.email}
            />
            <Field
              label="Số điện thoại"
              name="phoneNumber"
              type="tel"
              value={str(application.sdt ?? profile.sdt)}
              error={fieldErrors.phoneNumber}
            />
          </div>
          <Field
            label="Mã số thuế"
            name="taxCode"
            defaultValue={str(savedStore.maSoThue)}
            error={fieldErrors.taxCode}
          />
          <label className="onboarding-consent">
            <input type="checkbox" name="sellerConsent" required />
            {fieldErrors.sellerConsent && <span className="field-error" role="alert">{fieldErrors.sellerConsent}</span>}
            <span>
              Tôi xác nhận thông tin đã cung cấp là chính xác và đồng ý với
              chính sách bảo mật của StillGood.
            </span>
          </label>
        </section>
        <div className="onboarding-actions">
          <button
            type="button"
            className="secondary"
            disabled={sellerStep === 0 || busy}
            onClick={() => setSellerStep((x) => x - 1)}
          >
            Quay lại
          </button>
          {sellerStep < 3 ? (
            <button
              type="button"
              className="primary"
              key="next-step"
              onClick={(e) => {
                e.preventDefault();
                advanceSellerStep(e.currentTarget.form);
              }}
            >
              Tiếp theo <ArrowRight size={17} />
            </button>
          ) : (
            <button type="submit" name="sellerSubmit" className="primary" disabled={busy}>
              {busy ? "Đang hoàn tất…" : "Hoàn tất"} <Check size={17} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
