"use client";
import type { Dispatch, SetStateAction } from "react";
import { type FormEvent } from "react";
import {
  FieldError,
  num,
  type Raw,
  raw,
  send,
  str,
  uploadImage,
  type Session,
  type Store,
} from "../../lib/api";
import { data } from "../../lib/form-data";
import { lotDateErrors } from "../seller/lot-date-validation";
import { labelDateTimeToUtc } from "../../../../../lib/expiry-input";
import { coordinates } from "../stores/store-discovery";

type Dependencies = {
  session: Session | null;
  perform: (fn: () => Promise<void>) => Promise<void>;
  modal: "password" | "address" | "product" | "store" | "lot" | null;
  addresses: Raw[];
  sellerStores: Store[];
  editingStoreId: number;
  setEditingStoreId: Dispatch<SetStateAction<number>>;
  sellerProducts: Raw[];
  editingProductId: number;
  setEditingProductId: Dispatch<SetStateAction<number>>;
  setCategoryRows: Dispatch<SetStateAction<Raw[]>>;
  setSellerProductPage: Dispatch<SetStateAction<number>>;
  refreshPrivate: (requestedSellerPage?: number) => Promise<void>;
  setNewLotProductId: Dispatch<SetStateAction<number>>;
  setModal: Dispatch<
    SetStateAction<"password" | "address" | "product" | "store" | "lot" | null>
  >;
  setNotice: Dispatch<SetStateAction<string>>;
  markReplaceHistory?: () => void;
};
export function useEditActions({
  session,
  perform,
  modal,
  addresses,
  sellerStores,
  editingStoreId,
  setEditingStoreId,
  sellerProducts,
  editingProductId,
  setEditingProductId,
  setCategoryRows,
  setSellerProductPage,
  refreshPrivate,
  setNewLotProductId,
  setModal,
  setNotice,
  markReplaceHistory,
}: Dependencies) {
  async function saveModal(e: FormEvent<HTMLFormElement>) {
    const formData = new FormData(e.currentTarget);
    const imageFile = formData.get("imageFile");
    const storeImageFile = formData.get("storeImageFile");
    const licenseImageFile = formData.get("licenseImageFile");
    const extraImageFiles = formData
      .getAll("extraImageFiles")
      .filter((x): x is File => x instanceof File && x.size > 0);
    const f = data(e);
    await perform(async () => {
      if (modal === "address") {
        if (session?.role !== "Buyer")
          throw new Error(
            "Địa chỉ nhận hàng chỉ dành cho tài khoản người mua. Vui lòng đăng nhập bằng tài khoản người mua.",
          );
        const point = coordinates(f.viDo, f.kinhDo);
        if (!point)
          throw new Error("Vui lòng chọn điểm giao hàng trên bản đồ.");
        await send("/api/addresses", "POST", {
          diaChi: f.diaChi,
          tenNguoiNhan: f.tenNguoiNhan,
          sdt: f.sdt,
          macDinh: addresses.length === 0,
          viDo: point.latitude,
          kinhDo: point.longitude,
        });
      }
      if (modal === "store") {
        const editingStore = sellerStores.find((s) => s.id === editingStoreId);
        const hasNewLicense =
          licenseImageFile instanceof File && licenseImageFile.size > 0;
        const hasNewStoreImage =
          storeImageFile instanceof File && storeImageFile.size > 0;
        const errors: Record<string, string> = {};
        if (!str(f.tenCuaHang).trim())
          errors.tenCuaHang = "Vui lòng nhập tên cửa hàng.";
        if (!str(f.diaChi).trim()) errors.diaChi = "Vui lòng nhập địa chỉ.";
        if (!str(f.maSoThue).trim())
          errors.maSoThue = "Vui lòng nhập mã số thuế.";
        if (!hasNewLicense && !editingStore?.licenseImage)
          errors.licenseImage = "Vui lòng tải ảnh giấy phép kinh doanh.";
        else if (hasNewLicense) {
          const file = licenseImageFile as File;
          if (file.size > 10 * 1024 * 1024)
            errors.licenseImage =
              "Ảnh giấy phép kinh doanh không được vượt quá 10 MB.";
          else if (
            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
          )
            errors.licenseImage =
              "Ảnh giấy phép kinh doanh phải là JPEG, PNG hoặc WebP.";
        }
        if (hasNewStoreImage) {
          const file = storeImageFile as File;
          if (file.size > 10 * 1024 * 1024)
            errors.storeImage =
              "Ảnh đại diện cửa hàng không được vượt quá 10 MB.";
          else if (
            !["image/jpeg", "image/png", "image/webp"].includes(file.type)
          )
            errors.storeImage =
              "Ảnh đại diện cửa hàng phải là JPEG, PNG hoặc WebP.";
        }
        if (Object.keys(errors).length) throw new FieldError(errors);
        const hinhAnhGiayPhep = hasNewLicense
          ? await uploadImage(licenseImageFile as File, "private-documents")
          : editingStore?.licenseImage;
        const hinhAnh = hasNewStoreImage
          ? await uploadImage(storeImageFile as File, "store-images")
          : editingStore?.image;
        await send(
          editingStoreId ? `/api/stores/${editingStoreId}` : "/api/stores",
          editingStoreId ? "PUT" : "POST",
          {
            ...f,
            storeImageFile: undefined,
            licenseImageFile: undefined,
            hinhAnh,
            hinhAnhGiayPhep,
          },
        );
        setEditingStoreId(0);
      }
      if (modal === "product") {
        if (!f.donViTinh?.trim()) throw new FieldError({ donViTinh: "Vui lòng chọn đơn vị tính." });
        const editingProduct = sellerProducts.find(
          (p) => num(p.maSanPham) === editingProductId,
        );
        const hasNewImage = imageFile instanceof File && imageFile.size > 0;
        if (!hasNewImage && !editingProduct?.hinhAnh)
          throw new Error("Vui lòng chọn ảnh sản phẩm.");
        if (hasNewImage) {
          const file = imageFile as File;
          if (file.size > 10 * 1024 * 1024)
            throw new Error("Ảnh sản phẩm không được vượt quá 10 MB.");
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
            throw new Error("Ảnh sản phẩm phải là JPEG, PNG hoặc WebP.");
        }
        if (!Number.isInteger(Number(f.giaGoc)))
          throw new Error(
            "Giá gốc phải là số nguyên, không chấp nhận số thập phân.",
          );
        const keptExtraImages = (f.anhPhuGiu || "")
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean);
        if (keptExtraImages.length + extraImageFiles.length > 5)
          throw new Error("Tối đa 5 ảnh phụ cho mỗi sản phẩm.");
        if (
          extraImageFiles.some(
            (file) =>
              file.size > 10 * 1024 * 1024 ||
              !["image/jpeg", "image/png", "image/webp"].includes(file.type),
          )
        )
          throw new Error(
            "Ảnh phụ phải là JPEG, PNG hoặc WebP, tối đa 10 MB/ảnh.",
          );
        let maDanhMuc = Number(f.maDanhMuc);
        if (f.maDanhMuc === "__new__") {
          const tenDanhMucMoi = f.tenDanhMucMoi?.trim();
          if (!tenDanhMucMoi)
            throw new Error("Vui lòng nhập tên danh mục mới.");
          const category = raw(
            await send("/api/categories", "POST", {
              tenDanhMuc: tenDanhMucMoi,
              maCuaHang: Number(f.maCuaHang),
            }),
          );
          maDanhMuc = num(category.maDanhMuc);
          setCategoryRows((rows) => [...rows, category]);
        }
        const hinhAnh = hasNewImage
          ? await uploadImage(imageFile as File)
          : editingProduct?.hinhAnh;
        const newExtraImages = await Promise.all(
          extraImageFiles.map((file) => uploadImage(file)),
        );
        const saved = raw(
          await send(
            editingProductId
              ? `/api/products/${editingProductId}`
              : "/api/products",
            editingProductId ? "PUT" : "POST",
            {
              ...f,
              imageFile: undefined,
              extraImageFiles: undefined,
              anhPhuGiu: undefined,
              tenDanhMucMoi: undefined,
              hinhAnh,
              anhPhu: [...keptExtraImages, ...newExtraImages],
              maDanhMuc,
              maCuaHang: Number(f.maCuaHang),
              giaGoc: Number(f.giaGoc),
              trongLuongGram: f.trongLuongGram
                ? Number(f.trongLuongGram)
                : undefined,
            },
          ),
        );
        setEditingProductId(0);
        if (!editingProductId) {
          setSellerProductPage(1);
          await refreshPrivate(1);
          setNewLotProductId(num(saved.maSanPham));
          markReplaceHistory?.();
          setModal("lot");
          setNotice("Đã tạo sản phẩm. Nhập lô hàng để bắt đầu đăng bán.");
          return;
        }
      }
      if (modal === "lot") {
        const errors: Record<string, string> = { ...lotDateErrors(f.ngaySanXuat || "", f.hanSuDung || "") };
        const expiryInstant = labelDateTimeToUtc(f.hanSuDung || "");
        if (!expiryInstant) errors.hanSuDung = "Vui lòng nhập ngày giờ cụ thể trên nhãn theo giờ Việt Nam. HSD chỉ có ngày chưa có chính sách áp dụng.";
        if (!f.hanSuDung) errors.hanSuDung = "Vui lòng chọn hạn sử dụng.";
        for (const key of ["phanTramGiamToiThieu", "phanTramGiamToiDa"]) {
          if (!f.giaBan && (!/^\d+$/.test(f[key] || "") || Number(f[key]) > 100))
            errors[key] = "Vui lòng nhập phần trăm là số nguyên từ 0 đến 100.";
        }
        if (Number(f.phanTramGiamToiThieu) > Number(f.phanTramGiamToiDa))
          errors.phanTramGiamToiDa = "Mức giảm tối đa phải lớn hơn hoặc bằng mức giảm tối thiểu.";
        if (Object.keys(errors).length) throw new FieldError(errors);
        if (Number(f.phanTramGiamToiThieu) > Number(f.phanTramGiamToiDa))
          throw new Error(
            "Mức giảm tối thiểu phải nhỏ hơn hoặc bằng mức giảm tối đa.",
          );
        await send("/api/lots", "POST", {
          ...f,
          maSanPham: Number(f.maSanPham),
          soLuongNhap: Number(f.soLuongNhap),
          phanTramGiamToiThieu: Number(f.phanTramGiamToiThieu || 0),
          phanTramGiamToiDa: Number(f.phanTramGiamToiDa || 0),
          ngayNhap: new Date().toISOString(),
          ngaySanXuat: f.ngaySanXuat
            ? new Date(f.ngaySanXuat).toISOString()
            : null,
          hanSuDung: expiryInstant,
          loaiHanSuDung: "DATE_TIME",
          hanSuDungThoiDiem: expiryInstant,
          viTriKho: f.viTriKho?.trim() || null,
          giaBan: f.giaBan ? Number(f.giaBan) : null,
        });
        setNewLotProductId(0);
      }
      if (modal === "password") {
        if (f.newPassword !== f.confirmPassword)
          throw new Error("Mật khẩu xác nhận chưa khớp.");
        await send("/api/profile/password", "PUT", {
          currentPassword: f.oldPassword,
          newPassword: f.newPassword,
        });
      }
      setModal(null);
      await refreshPrivate();
      setNotice("Đã lưu thành công.");
    });
  }
  return { saveModal };
}
