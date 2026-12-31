"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Check, Info, Lock } from "lucide-react";
import { Field } from "../../components/ui/field";
import { ApplicationLoadState } from "../../components/ui/application-load-state";
import { sessionIdentity } from "../../lib/session-identity";
import { ImagePreviewField } from "../../components/ui/image-preview-field";
import { ProvinceWardPicker } from "../stores/province-ward-picker";
import { StoreMapPicker } from "../stores/store-map-picker";
import type { Coordinates } from "../stores/store-discovery";
import type { NormalizedAddress } from "@stillgood/shared/address-geocoding";
import { label, str, raw, request, type Raw } from "../../lib/api";
import { useMarketplace } from "../shared/marketplace-provider";

const STEP_NAMES = ["Thông tin Shop", "Thông tin định danh", "Thông tin thuế"];

const DRAFT_KEY = "stillgood:seller_onboarding_draft";

type OnboardingDraft = {
  owner?: string;
  step?: number;
  tenCuaHang?: string;
  moTa?: string;
  provinceCode?: string;
  wardCode?: string;
  detail?: string;
  shopAddress?: string;
  point?: Coordinates | null;
  legalFullName?: string;
  citizenId?: string;
  businessType?: string;
  taxCode?: string;
  email?: string;
  phoneNumber?: string;
};

function loadDraft(owner: string): OnboardingDraft {
  try {
    const rawData = sessionStorage.getItem(DRAFT_KEY);
    const draft = rawData ? (JSON.parse(rawData) as OnboardingDraft) : {};
    return draft.owner === owner ? draft : {};
  } catch {
    return {};
  }
}

function saveDraft(draft: OnboardingDraft) {
  try {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {}
}

export function clearOnboardingDraft() {
  try {
    sessionStorage.removeItem(DRAFT_KEY);
  } catch {}
}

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
        const provinces = (await import("../../data/vietnam-provinces.json"))
          .default;
        const address = str(raw(application.store).diaChi);
        const parts = address.split(",").map((p) => p.trim());
        const province = provinces.find(
          (p) =>
            p.name.toLocaleLowerCase("vi") ===
            parts.at(-1)?.toLocaleLowerCase("vi"),
        );
        const ward = province?.wards.find(
          (w) =>
            w.name.toLocaleLowerCase("vi") ===
            parts.at(-2)?.toLocaleLowerCase("vi"),
        );
        Object.assign(saved, {
          provinceCode: ward ? (province?.code ?? "") : "",
          wardCode: ward?.code ?? "",
          addressDetail: ward ? parts.slice(0, -2).join(", ") : address,
        });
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
    sellerReviewStatus,
    sellerReviewReason,
  } = useMarketplace();
  const owner = sessionIdentity(session);
  const draft = loadDraft(owner);
  const resubmitting =
    sellerReviewStatus === "REJECTED" ||
    sellerReviewStatus === "REQUIRES_UPDATE";

  const [shopName, setShopName] = useState(
    () => draft.tenCuaHang ?? str(savedStore.tenCuaHang),
  );
  const [shopDescription, setShopDescription] = useState(
    () => draft.moTa ?? str(savedStore.moTa),
  );
  const [legalFullName, setLegalFullName] = useState(
    () => draft.legalFullName ?? str(application.hoVaTen),
  );
  const [shopAddress, setShopAddress] = useState(
    () => draft.shopAddress ?? str(savedStore.diaChi),
  );
  const [provinceCode, setProvinceCode] = useState(
    () => draft.provinceCode ?? str(application.provinceCode),
  );
  const [wardCode, setWardCode] = useState(
    () => draft.wardCode ?? str(application.wardCode),
  );
  const [detail, setDetail] = useState(
    () => draft.detail ?? str(application.addressDetail),
  );
  const [point, setPoint] = useState<Coordinates | null>(() =>
    draft.point !== undefined
      ? draft.point
      : savedStore.viDo != null && savedStore.kinhDo != null
        ? {
            latitude: Number(savedStore.viDo),
            longitude: Number(savedStore.kinhDo),
          }
        : null,
  );
  const [fieldHints, setFieldHints] = useState<{
    detail?: string;
    ward?: string;
    province?: string;
  }>({});
  const [citizenId, setCitizenId] = useState(
    () => draft.citizenId ?? str(application.cccd),
  );
  const [businessType, setBusinessType] = useState(
    () => draft.businessType ?? (str(savedStore.loaiHinhKinhDoanh) || "PERSONAL"),
  );
  const [taxCode, setTaxCode] = useState(
    () => draft.taxCode ?? str(savedStore.maSoThue),
  );
  const [billingEmail, setBillingEmail] = useState(
    () => draft.email ?? str(application.email ?? profile.email),
  );
  const [phoneNumber, setPhoneNumber] = useState(
    () => draft.phoneNumber ?? str(application.sdt ?? profile.sdt),
  );

  // Restore step from saved draft on initial mount
  useEffect(() => {
    if (draft.step && draft.step > 0 && sellerStep === 0) {
      setSellerStep(draft.step);
    }
  }, []);

  // Save draft whenever any field changes
  useEffect(() => {
    saveDraft({
      owner,
      step: sellerStep,
      tenCuaHang: shopName,
      moTa: shopDescription,
      provinceCode,
      wardCode,
      detail,
      shopAddress,
      point,
      legalFullName,
      citizenId,
      businessType,
      taxCode,
      email: billingEmail,
      phoneNumber,
    });
  }, [
    owner,
    sellerStep,
    shopName,
    shopDescription,
    provinceCode,
    wardCode,
    detail,
    shopAddress,
    point,
    legalFullName,
    citizenId,
    businessType,
    taxCode,
    billingEmail,
    phoneNumber,
  ]);

  // Handle browser back/forward buttons
  useEffect(() => {
    const state = window.history.state || {};
    if (state.onboardingStep === sellerStep) return;
    if (typeof state.onboardingStep !== "number") {
      window.history.replaceState({ ...state, onboardingStep: sellerStep }, "", window.location.href);
    } else {
      window.history.pushState({ ...state, onboardingStep: sellerStep, onboardingPreviousStep: state.onboardingStep }, "", window.location.href);
    }
  }, [sellerStep]);
  useEffect(() => {
    const onPopState = (event: PopStateEvent) => {
      if (event.state && Number.isInteger(event.state.onboardingStep) && event.state.onboardingStep >= 0 && event.state.onboardingStep <= 2) {
        setSellerStep(event.state.onboardingStep);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [setSellerStep]);

  function handleNextStep(e: React.MouseEvent<HTMLButtonElement>) {
    e.preventDefault();
    const form = e.currentTarget.form;
    if (form) {
      advanceSellerStep(form);
    }
  }

  function handlePrevStep() {
    if (sellerStep > 0) {
      if (typeof window.history.state?.onboardingPreviousStep === "number") {
        window.history.back();
      } else {
        window.history.replaceState({ ...window.history.state, onboardingStep: sellerStep - 1 }, "", window.location.href);
        setSellerStep((x) => Math.max(0, x - 1));
      }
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
      setFieldHints((h) => ({ ...h, detail: undefined }));
    }
  }

  // Cá nhân không có mã số thuế riêng — dùng luôn số CCCD nếu có, khóa không cho sửa
  // để tránh lệch với CCCD đã khai ở bước trước.
  useEffect(() => {
    if (businessType === "PERSONAL" && citizenId && taxCode !== citizenId) {
      setTaxCode(citizenId);
    }
  }, [businessType, citizenId, taxCode]);
  return (
    <div className="seller-onboarding">
      <div className="onboarding-header">
        <span className="eyebrow">THIẾT LẬP KÊNH NGƯỜI BÁN</span>
        <h1>{STEP_NAMES[sellerStep]}</h1>
        <p>Dùng chung tài khoản mua hàng hiện tại của bạn.</p>
      </div>
      {resubmitting && (
        <p className="onboarding-error" role="alert">
          Hồ sơ người bán trước đó:{" "}
          {label[sellerReviewStatus] || sellerReviewStatus}
          {sellerReviewReason && ` — Lý do: ${sellerReviewReason}`}. Vui lòng
          cập nhật và gửi lại.
        </p>
      )}
      <div className="onboarding-steps">
        {STEP_NAMES.map((name, index) => (
          <div
            className={index <= sellerStep ? "step active" : "step"}
            key={name}
          >
            <span>{index < sellerStep ? <Check size={16} /> : index + 1}</span>
            <b>{name}</b>
          </div>
        ))}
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
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            error={fieldErrors.tenCuaHang}
          />
          <ProvinceWardPicker
            provinceCode={provinceCode}
            wardCode={wardCode}
            detail={detail}
            onProvinceChange={(code) => {
              setProvinceCode(code);
              setWardCode("");
              setFieldHints((h) => ({ ...h, ward: undefined }));
            }}
            onWardChange={(code) => {
              setWardCode(code);
              setFieldHints((h) => ({ ...h, ward: undefined }));
            }}
            onDetailChange={setDetail}
            fieldHints={fieldHints}
            onAddressChange={setShopAddress}
          />
          {fieldErrors.businessAddress && (
            <span className="field-error" role="alert">
              {fieldErrors.businessAddress}
            </span>
          )}
          <Field
            label="Mô tả Shop"
            name="moTa"
            value={shopDescription}
            onChange={(e) => setShopDescription(e.target.value)}
            required={false}
          />
          <StoreMapPicker
            initial={point}
            activePoint={point}
            onChange={setPoint}
            addressQuery={shopAddress}
            onAddressResolved={handleAddressResolved}
          />
          {fieldErrors.viDo && (
            <span className="field-error" role="alert">
              {fieldErrors.viDo}
            </span>
          )}
          <ImagePreviewField
            label="Ảnh đại diện cửa hàng (không bắt buộc)"
            name="storeImageFile"
            accept="image/jpeg,image/png,image/webp"
            hint="JPEG, PNG hoặc WebP, tối đa 10 MB."
            error={fieldErrors.storeImage}
          />
          <ImagePreviewField
            label="Ảnh giấy phép kinh doanh"
            name="licenseImageFile"
            accept="image/jpeg,image/png,image/webp"
            hint="Bắt buộc để Admin phê duyệt cửa hàng. JPEG, PNG hoặc WebP, tối đa 10 MB."
            error={fieldErrors.licenseImage}
            required={!savedStore.hinhAnhGiayPhep}
          />
          {Boolean(savedStore.hinhAnhGiayPhep) && (
            <p className="small">
              Ảnh đã được lưu. Chỉ chọn ảnh mới nếu muốn thay thế.
            </p>
          )}
        </section>
        <section data-seller-step="1" hidden={sellerStep !== 1}>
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
        <section data-seller-step="2" hidden={sellerStep !== 2}>
          <h2>Thông tin thuế</h2>
          <label className="field">
            Loại hình kinh doanh
            <select
              name="businessType"
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
            >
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
              value={billingEmail}
              onChange={(e) => setBillingEmail(e.target.value)}
              error={fieldErrors.email}
            />
            <Field
              label="Số điện thoại"
              name="phoneNumber"
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              error={fieldErrors.phoneNumber}
            />
          </div>
          <label
            className={fieldErrors.taxCode ? "field field-invalid" : "field"}
          >
            Mã số thuế
            <input
              name="taxCode"
              value={taxCode}
              onChange={(e) => setTaxCode(e.target.value)}
              readOnly={businessType === "PERSONAL" && Boolean(citizenId)}
              required
              placeholder={
                businessType === "PERSONAL"
                  ? "Tự động điền theo số CCCD"
                  : "Nhập mã số thuế"
              }
              title={
                businessType === "PERSONAL"
                  ? "Cá nhân dùng số CCCD làm mã số thuế."
                  : undefined
              }
            />
          </label>
          {businessType === "PERSONAL" && (
            <p className="small">
              Cá nhân dùng luôn số CCCD đã nhập ở bước trước làm mã số thuế.
            </p>
          )}
          {fieldErrors.taxCode && (
            <span className="field-error" role="alert">
              {fieldErrors.taxCode}
            </span>
          )}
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
            onClick={handlePrevStep}
          >
            Quay lại
          </button>
          {sellerStep < 2 ? (
            <button
              type="button"
              className="primary"
              key="next-step"
              onClick={handleNextStep}
            >
              Tiếp theo <ArrowRight size={17} />
            </button>
          ) : (
            <button
              type="submit"
              name="sellerSubmit"
              className="primary"
              disabled={busy}
            >
              {busy ? "Đang hoàn tất…" : "Hoàn tất"} <Check size={17} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
