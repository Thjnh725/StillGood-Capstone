"use client";
import { normalizeUsername, registrationUsernameError } from "../../../../../packages/shared/credentials";
import type { Dispatch, SetStateAction } from "react";
import { type FormEvent } from "react";
import {
  ApiError,
  FieldError,
  type Session,
  list,
  raw,
  request,
  send,
  setSession,
  str,
  uploadImage,
} from "../../lib/api";
import { data } from "../../lib/form-data";

type Dependencies = {
  perform: (fn: () => Promise<void>) => Promise<void>;
  auth: "login" | "register" | null;
  setAuth: Dispatch<SetStateAction<"login" | "register" | null>>;
  setNotice: Dispatch<SetStateAction<string>>;
  updateSession: Dispatch<SetStateAction<Session | null>>;
  sellerStep: number;
  session: Session | null;
  setSellerRegistrationNeeded: Dispatch<SetStateAction<boolean>>;
  setSellerStep: Dispatch<SetStateAction<number>>;
  setError: Dispatch<SetStateAction<string>>;
  setFieldErrors: Dispatch<SetStateAction<Record<string, string>>>;
};
export function useAuthActions({
  perform,
  auth,
  setAuth,
  setNotice,
  updateSession,
  sellerStep,
  session,
  setSellerRegistrationNeeded,
  setSellerStep,
  setError,
  setFieldErrors,
}: Dependencies) {
  async function login(e: FormEvent<HTMLFormElement>) {
    const form = e.currentTarget;
    const f = data(e);
    await perform(async () => {
      if (auth === "register") {
        const fullName = f.fullName.trim();
        const username = normalizeUsername(f.username);
        const email = f.email.trim();
        const phoneNumber = f.phoneNumber.replace(/[\s.-]/g, "");
        if (fullName.length < 2)
          throw new Error("Họ và tên phải có ít nhất 2 ký tự.");
        const usernameError = registrationUsernameError(username);
        if (usernameError) throw new FieldError({ username: usernameError });
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
          throw new Error("Email không đúng định dạng.");
        if (!/^(?:\+84|0)(?:3|5|7|8|9)\d{8}$/.test(phoneNumber))
          throw new Error("Số điện thoại Việt Nam không hợp lệ.");
        if (f.password.length < 8)
          throw new Error("Mật khẩu phải có ít nhất 8 ký tự.");
        if (new TextEncoder().encode(f.password).length > 72)
          throw new Error("Mật khẩu không được vượt quá 72 byte.");
        if (f.password !== f.confirmPassword)
          throw new Error("Mật khẩu xác nhận không khớp.");
        await send("/api/auth/register/buyer", "POST", {
          fullName,
          email,
          phoneNumber,
          username,
          password: f.password,
        });
        form.reset();
        setAuth("login");
        setNotice(
          "Đăng ký thành công. Vui lòng đăng nhập lại bằng tài khoản vừa tạo.",
        );
        return;
      }
      const credentials = {
        username: normalizeUsername(f.username),
        password: f.password,
        rememberMe: new FormData(form).get("rememberMe") === "on",
      };
      // Buyer sessions let useSellerSession check whether onboarding is needed.
      // Keep supporting existing accounts that only have Seller credentials.
      let loginResult: unknown;
      try {
        loginResult = await send("/api/auth/login?role=buyer", "POST", credentials);
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 401) throw error;
        loginResult = await send("/api/auth/login?role=seller", "POST", credentials);
      }
      const result = raw(loginResult);
      if (!str(result.accessToken))
        throw new Error("Máy chủ chưa trả về phiên đăng nhập hợp lệ.");
      const s = {
        accessToken: str(result.accessToken),
        fullName: str(result.fullName),
        role: str(result.role),
        expiresAt: str(result.expiresAt),
      };
      setSession(s);
      updateSession(s);
      setError("");
      setAuth(null);
      setNotice(`Chào mừng ${s.fullName}!`);
    });
  }
  async function registerSeller(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sellerStep < 2) {
      advanceSellerStep(e.currentTarget);
      return;
    }
    if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("name") !== "sellerSubmit") return;
    const formData = new FormData(e.currentTarget);
    const frontFile = formData.get("frontImage");
    const backFile = formData.get("backImage");
    const licenseFile = formData.get("licenseImageFile");
    const storeImageFile = formData.get("storeImageFile");
    const f = Object.fromEntries(formData.entries());
    const errors: Record<string, string> = {};
    if (formData.get("sellerConsent") !== "on")
      errors.sellerConsent = "Vui lòng xác nhận thông tin và đồng ý với chính sách bảo mật.";
    if (!str(f.tenCuaHang).trim())
      errors.tenCuaHang = "Vui lòng nhập tên Shop.";
    if (
      (!str(f.provinceCode).trim() || !str(f.wardCode).trim()) &&
      str(f.businessAddress) !== str(f.existingBusinessAddress)
    )
      errors.businessAddress = "Vui lòng chọn Tỉnh/Thành phố và Phường/Xã.";
    else if (!str(f.businessAddress).trim())
      errors.businessAddress = "Vui lòng nhập địa chỉ chi tiết.";
    if (!str(f.viDo).trim() || !str(f.kinhDo).trim())
      errors.viDo = "Vui lòng chọn vị trí cửa hàng trên bản đồ.";
    if (!(licenseFile instanceof File) || licenseFile.size === 0) {
      if (!str(formData.get("existingLicenseImage")))
        errors.licenseImage = "Vui lòng tải ảnh giấy phép kinh doanh.";
    } else if (licenseFile.size > 10 * 1024 * 1024)
      errors.licenseImage =
        "Ảnh giấy phép kinh doanh không được vượt quá 10 MB.";
    else if (
      !["image/jpeg", "image/png", "image/webp"].includes(licenseFile.type)
    )
      errors.licenseImage =
        "Ảnh giấy phép kinh doanh phải là JPEG, PNG hoặc WebP.";
    if (
      storeImageFile instanceof File &&
      storeImageFile.size > 0 &&
      (storeImageFile.size > 10 * 1024 * 1024 ||
        !["image/jpeg", "image/png", "image/webp"].includes(
          storeImageFile.type,
        ))
    )
      errors.storeImage =
        "Ảnh đại diện cửa hàng phải là JPEG, PNG hoặc WebP, tối đa 10 MB.";
    if (str(f.fullName).trim().length < 2 || str(f.fullName).trim().length > 100)
      errors.fullName = "Vui lòng nhập họ tên thật theo CCCD, từ 2 đến 100 ký tự.";
    if (!str(f.citizenId).trim())
      errors.citizenId = "Vui lòng nhập số căn cước công dân.";
    else if (!/^\d{12}$/.test(str(f.citizenId).trim()))
      errors.citizenId = "Số căn cước công dân phải gồm đúng 12 chữ số.";
    if (!(frontFile instanceof File) || frontFile.size === 0) {
      if (!str(formData.get("existingFrontImage")))
        errors.frontImage = "Vui lòng tải ảnh mặt trước CCCD.";
    } else if (frontFile.size > 10 * 1024 * 1024)
      errors.frontImage = "Ảnh CCCD không được vượt quá 10 MB.";
    else if (
      !["image/jpeg", "image/png", "image/webp"].includes(frontFile.type)
    )
      errors.frontImage = "Ảnh CCCD phải là JPEG, PNG hoặc WebP.";
    if (!(backFile instanceof File) || backFile.size === 0) {
      if (!str(formData.get("existingBackImage")))
        errors.backImage = "Vui lòng tải ảnh mặt sau CCCD.";
    } else if (backFile.size > 10 * 1024 * 1024)
      errors.backImage = "Ảnh CCCD không được vượt quá 10 MB.";
    else if (!["image/jpeg", "image/png", "image/webp"].includes(backFile.type))
      errors.backImage = "Ảnh CCCD phải là JPEG, PNG hoặc WebP.";
    if (!str(f.email).trim())
      errors.email = "Vui lòng nhập email nhận hóa đơn điện tử.";
    if (!str(f.phoneNumber).trim())
      errors.phoneNumber = "Vui lòng nhập số điện thoại.";
    if (!str(f.taxCode).trim()) errors.taxCode = "Vui lòng nhập mã số thuế.";
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }
    await perform(async () => {
      const buyerSession = session;
      try {
        const [frontImage, backImage, hinhAnhGiayPhep, hinhAnh] =
          await Promise.all([
            frontFile instanceof File && frontFile.size > 0
              ? uploadImage(frontFile, "private-documents")
              : Promise.resolve(
                  str(formData.get("existingFrontImage")) || undefined,
                ),
            backFile instanceof File && backFile.size > 0
              ? uploadImage(backFile, "private-documents")
              : Promise.resolve(
                  str(formData.get("existingBackImage")) || undefined,
                ),
            licenseFile instanceof File && licenseFile.size > 0
              ? uploadImage(licenseFile, "private-documents")
              : Promise.resolve(
                  str(formData.get("existingLicenseImage")) || undefined,
                ),
            storeImageFile instanceof File && storeImageFile.size > 0
              ? uploadImage(storeImageFile, "store-images")
              : Promise.resolve(
                  str(formData.get("existingStoreImage")) || undefined,
                ),
          ]);
        const result = raw(
          await send("/api/auth/register/seller", "POST", {
            fullName: str(f.fullName).trim(),
            email: str(f.email),
            phoneNumber: str(f.phoneNumber),
            citizenId: str(f.citizenId),
            frontImage,
            backImage,
          }),
        );
        const next = {
          accessToken: str(result.accessToken),
          fullName: str(result.fullName),
          role: str(result.role),
          expiresAt: str(result.expiresAt),
        };
        setSession(next);
        const currentStores = list(await request("/api/stores/mine"));
        const existingStore =
          currentStores.find(
            (s) => Number(s.maCuaHang) === Number(f.existingStoreId),
          ) ?? currentStores[0];
        await send(
          existingStore
            ? `/api/stores/${existingStore.maCuaHang}`
            : "/api/stores",
          existingStore ? "PUT" : "POST",
          {
            tenCuaHang: str(f.tenCuaHang),
            diaChi: str(f.businessAddress),
            maSoThue: str(f.taxCode),
            moTa: str(f.moTa),
            viDo: Number(f.viDo),
            kinhDo: Number(f.kinhDo),
            hinhAnhGiayPhep,
            hinhAnh,
            loaiHinhKinhDoanh: str(f.businessType) || "PERSONAL",
            hotline: existingStore?.hotline,
            gioLamViec: existingStore?.gioLamViec,
          },
        );
        try {
          sessionStorage.removeItem("stillgood:seller_onboarding_draft");
        } catch {}
        setSellerRegistrationNeeded(false);
        setSellerStep(0);
        updateSession(next);
        setNotice(
          "Đăng ký Kênh người bán thành công. Cửa hàng đang chờ Admin phê duyệt trước khi hoạt động và đăng bán sản phẩm.",
        );
      } catch (e) {
        setSession(buyerSession);
        updateSession(buyerSession);
        setSellerRegistrationNeeded(true);
        setSellerStep(2);
        throw e;
      }
    });
  }
  function advanceSellerStep(form: HTMLFormElement | null) {
    if (!form) {
      setError(
        "Không tìm thấy biểu mẫu đăng ký người bán. Vui lòng tải lại trang.",
      );
      return;
    }
    const formData = new FormData(form);
    const errors: Record<string, string> = {};
    if (sellerStep === 0) {
      if (!str(formData.get("tenCuaHang")).trim())
        errors.tenCuaHang = "Vui lòng nhập tên Shop.";
      if (
        (!str(formData.get("provinceCode")).trim() ||
          !str(formData.get("wardCode")).trim()) &&
        str(formData.get("businessAddress")) !==
          str(formData.get("existingBusinessAddress"))
      )
        errors.businessAddress = "Vui lòng chọn Tỉnh/Thành phố và Phường/Xã.";
      else if (!str(formData.get("businessAddress")).trim())
        errors.businessAddress = "Vui lòng nhập địa chỉ chi tiết.";
      if (
        !str(formData.get("viDo")).trim() ||
        !str(formData.get("kinhDo")).trim()
      )
        errors.viDo = "Vui lòng chọn vị trí cửa hàng trên bản đồ.";
      const license = formData.get("licenseImageFile");
      if (
        (!(license instanceof File) || license.size === 0) &&
        !str(formData.get("existingLicenseImage"))
      )
        errors.licenseImage = "Vui lòng tải ảnh giấy phép kinh doanh.";
    }
    if (sellerStep === 1) {
      const fullName = str(formData.get("fullName")).trim();
      if (fullName.length < 2 || fullName.length > 100)
        errors.fullName = "Vui lòng nhập họ tên thật theo CCCD, từ 2 đến 100 ký tự.";
      const citizenIdVal = str(formData.get("citizenId")).trim();
      if (!citizenIdVal) {
        errors.citizenId = "Vui lòng nhập số căn cước công dân.";
      } else if (!/^\d{12}$/.test(citizenIdVal)) {
        errors.citizenId = "Số căn cước công dân phải gồm đúng 12 chữ số.";
      }
      const front = formData.get("frontImage");
      const back = formData.get("backImage");
      if (!(front instanceof File) || front.size === 0) {
        if (!str(formData.get("existingFrontImage")))
          errors.frontImage = "Vui lòng tải ảnh mặt trước CCCD.";
      } else if (front.size > 10 * 1024 * 1024) {
        errors.frontImage = "Ảnh mặt trước CCCD không được vượt quá 10 MB.";
      } else if (
        !["image/jpeg", "image/png", "image/webp"].includes(front.type)
      ) {
        errors.frontImage =
          "Ảnh mặt trước CCCD phải là định dạng JPEG, PNG hoặc WebP.";
      }

      if (!(back instanceof File) || back.size === 0) {
        if (!str(formData.get("existingBackImage")))
          errors.backImage = "Vui lòng tải ảnh mặt sau CCCD.";
      } else if (back.size > 10 * 1024 * 1024) {
        errors.backImage = "Ảnh mặt sau CCCD không được vượt quá 10 MB.";
      } else if (
        !["image/jpeg", "image/png", "image/webp"].includes(back.type)
      ) {
        errors.backImage =
          "Ảnh mặt sau CCCD phải là định dạng JPEG, PNG hoặc WebP.";
      }
    }
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setError("");
    setSellerStep((step) => Math.min(2, step + 1));
  }
  return { login, registerSeller, advanceSellerStep };
}
