"use client";
import { normalizeUsername, registrationUsernameError } from "../../packages/shared/credentials";
import type { Dispatch, SetStateAction } from "react";
import { type FormEvent } from "react";
import {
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
  setAuth: (mode: "login" | "register" | null) => void;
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
      if (auth === "login") {
        if (!str(f.username).trim())
          throw new Error("Vui lòng nhập tên đăng nhập.");
        if (!str(f.password)) throw new Error("Vui lòng nhập mật khẩu.");
      }
      const result = raw(
        await send("/api/auth/login?role=buyer", "POST", {
          username: normalizeUsername(f.username),
          password: f.password,
          rememberMe: new FormData(form).get("rememberMe") === "on",
        }),
      );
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
    if (sellerStep < 3) {
      advanceSellerStep(e.currentTarget);
      return;
    }
    if ((e.nativeEvent as SubmitEvent).submitter?.getAttribute("name") !== "sellerSubmit") return;
    const formData = new FormData(e.currentTarget);
    const frontFile = formData.get("frontImage");
    const backFile = formData.get("backImage");
    const f = Object.fromEntries(formData.entries());
    const errors: Record<string, string> = {};
    if (formData.get("sellerConsent") !== "on")
      errors.sellerConsent = "Vui l?ng x?c nh?n th?ng tin v? ??ng ? v?i ch?nh s?ch b?o m?t.";
    const emailStr = str(f.email).trim();
    const phoneStr = str(f.phoneNumber).trim();

    if (!str(f.tenCuaHang).trim())
      errors.tenCuaHang = "Vui lòng nhập tên Shop.";
    else if (str(f.tenCuaHang).trim().length < 2)
      errors.tenCuaHang = "Tên Shop phải có ít nhất 2 ký tự.";

    if (!str(f.businessAddress).trim())
      errors.businessAddress = "Vui lòng nhập địa chỉ lấy hàng.";
    else if (str(f.businessAddress).trim().length < 5)
      errors.businessAddress = "Địa chỉ lấy hàng phải có ít nhất 5 ký tự.";

    const citizenIdVal = str(f.citizenId).trim();
    if (str(f.fullName).trim().length < 2 || str(f.fullName).trim().length > 100)
      errors.fullName = "Vui lòng nhập họ tên thật theo CCCD, từ 2 đến 100 ký tự.";
    if (!citizenIdVal) {
      errors.citizenId = "Vui lòng nhập số căn cước công dân.";
    } else if (!/^\d{12}$/.test(citizenIdVal)) {
      errors.citizenId = "Số căn cước công dân phải gồm đúng 12 chữ số.";
    }

    if (!(frontFile instanceof File) || frontFile.size === 0) {
      if (!str(formData.get("existingFrontImage")))
        errors.frontImage = "Vui lòng tải ảnh mặt trước CCCD.";
    } else if (frontFile.size > 10 * 1024 * 1024)
      errors.frontImage = "Ảnh mặt trước CCCD không được vượt quá 10 MB.";
    else if (
      !["image/jpeg", "image/png", "image/webp"].includes(frontFile.type)
    )
      errors.frontImage =
        "Ảnh mặt trước CCCD phải là định dạng JPEG, PNG hoặc WebP.";

    if (!(backFile instanceof File) || backFile.size === 0) {
      if (!str(formData.get("existingBackImage")))
        errors.backImage = "Vui lòng tải ảnh mặt sau CCCD.";
    } else if (backFile.size > 10 * 1024 * 1024)
      errors.backImage = "Ảnh mặt sau CCCD không được vượt quá 10 MB.";
    else if (!["image/jpeg", "image/png", "image/webp"].includes(backFile.type))
      errors.backImage =
        "Ảnh mặt sau CCCD phải là định dạng JPEG, PNG hoặc WebP.";

    if (!emailStr) errors.email = "Vui lòng nhập email nhận hóa đơn điện tử.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailStr))
      errors.email = "Email không đúng định dạng (ví dụ: user@example.com).";

    if (!phoneStr) errors.phoneNumber = "Vui lòng nhập số điện thoại.";
    else if (!/^0(?:3|5|7|8|9)[0-9]{8}$/.test(phoneStr))
      errors.phoneNumber =
        "Số điện thoại không đúng định dạng di động Việt Nam (10 chữ số, bắt đầu bằng 03, 05, 07, 08, 09).";

    if (!str(f.taxCode).trim()) errors.taxCode = "Vui lòng nhập mã số thuế.";

    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }
    await perform(async () => {
      const buyerSession = session;
      try {
        const [frontImage, backImage] = await Promise.all([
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
            hinhAnh: existingStore?.hinhAnh,
            hinhAnhGiayPhep: existingStore?.hinhAnhGiayPhep,
            loaiHinhKinhDoanh: existingStore?.loaiHinhKinhDoanh,
            viDo: existingStore?.viDo,
            kinhDo: existingStore?.kinhDo,
            hotline: existingStore?.hotline,
            gioLamViec: existingStore?.gioLamViec,
          },
        );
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
        setSellerStep(3);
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
      const shopName = str(formData.get("tenCuaHang")).trim();
      const addr = str(formData.get("businessAddress")).trim();
      if (!shopName) errors.tenCuaHang = "Vui lòng nhập tên Shop.";
      else if (shopName.length < 2)
        errors.tenCuaHang = "Tên Shop phải có ít nhất 2 ký tự.";
      if (!addr) errors.businessAddress = "Vui lòng nhập địa chỉ lấy hàng.";
      else if (addr.length < 5)
        errors.businessAddress = "Địa chỉ lấy hàng phải có ít nhất 5 ký tự.";
    }
    if (sellerStep === 1) {
      const shippingOptions = form.querySelectorAll<HTMLInputElement>(
        'section[data-seller-step="1"] input[type="checkbox"]',
      );
      if (![...shippingOptions].some((option) => option.checked))
        errors.shipping = "Vui lòng chọn ít nhất một hình thức giao nhận.";
    }
    if (sellerStep === 2) {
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
    setSellerStep((step) => Math.min(3, step + 1));
  }
  return { login, registerSeller, advanceSellerStep };
}
