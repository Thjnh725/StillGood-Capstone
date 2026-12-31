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
import { coordinates } from "../stores/store-discovery";
import { validateRecipientFields } from "../../lib/address-validation";

type Dependencies = {
  session: Session | null;
  perform: (fn: () => Promise<void>) => Promise<void>;
  modal: "password" | "address" | "product" | "store" | "lot" | null;
  addresses: Raw[];
  sellerStores: Store[];
  editingStoreId: number;
  setEditingStoreId: Dispatch<SetStateAction<number>>;
  setCategoryRows: Dispatch<SetStateAction<Raw[]>>;
  setSellerProductPage: Dispatch<SetStateAction<number>>;
  refreshPrivate: (requestedSellerPage?: number) => Promise<void>;
  setNewLotProductId: Dispatch<SetStateAction<number>>;
  setModal: Dispatch<
    SetStateAction<"password" | "address" | "product" | "store" | "lot" | null>
  >;
  setNotice: Dispatch<SetStateAction<string>>;
};
export function useEditActions({
  session,
  perform,
  modal,
  addresses,
  sellerStores,
  editingStoreId,
  setEditingStoreId,
  setCategoryRows,
  setSellerProductPage,
  refreshPrivate,
  setNewLotProductId,
  setModal,
  setNotice,
}: Dependencies) {
  async function saveModal(e: FormEvent<HTMLFormElement>) {
    const formData = new FormData(e.currentTarget);
    const imageFile = formData.get("imageFile");
    const storeImageFile = formData.get("storeImageFile");
    const licenseImageFile = formData.get("licenseImageFile");
    const f = data(e);
    await perform(async () => {
      if (modal === "address") {
        if (session?.role !== "Buyer")
          throw new Error(
            "Địa chỉ nhận hàng chỉ dành cho tài khoản người mua. Vui lòng đăng nhập bằng tài khoản người mua.",
          );
        const recipientErrors = validateRecipientFields({
          tenNguoiNhan: str(f.tenNguoiNhan),
          sdt: str(f.sdt),
        });
        if (Object.keys(recipientErrors).length > 0) {
          throw new FieldError(recipientErrors);
        }
        if (str(f.diaChi).split(",").length < 3)
          throw new Error("Vui lòng chọn đầy đủ Tỉnh/Thành phố, Phường/Xã và nhập số nhà, tên đường.");
        const point = coordinates(f.viDo, f.kinhDo);
        if (!point)
          throw new Error("Vui lòng chọn điểm giao hàng trên bản đồ.");
        await send("/api/addresses", "POST", {
          diaChi: f.diaChi,
          tenNguoiNhan: str(f.tenNguoiNhan).trim(),
          sdt: str(f.sdt).trim(),
          macDinh: addresses.length === 0 || f.macDinh === "on",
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
          ? await uploadImage(licenseImageFile as File)
          : editingStore?.licenseImage;
        const hinhAnh = hasNewStoreImage
          ? await uploadImage(storeImageFile as File)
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
        const errors: Record<string, string> = {};
        const tenSanPham = str(f.tenSanPham).trim();
        if (!tenSanPham) {
          errors.tenSanPham = "Vui lòng nhập tên sản phẩm.";
        } else if (tenSanPham.length < 2) {
          errors.tenSanPham = "Tên sản phẩm phải có ít nhất 2 ký tự.";
        }
        if (!f.maDanhMuc) {
          errors.maDanhMuc = "Vui lòng chọn danh mục.";
        }
        const giaGocNum = Number(f.giaGoc);
        if (!f.giaGoc || isNaN(giaGocNum) || !Number.isInteger(giaGocNum)) {
          errors.giaGoc = "Giá gốc phải là số nguyên.";
        } else if (giaGocNum < 1000) {
          errors.giaGoc = "Giá gốc phải từ 1.000đ trở lên.";
        }
        const donViTinh = str(f.donViTinh).trim();
        if (!donViTinh) {
          errors.donViTinh = "Vui lòng nhập đơn vị tính.";
        }
        if (!(imageFile instanceof File) || imageFile.size === 0) {
          errors.image = "Vui lòng chọn ảnh sản phẩm.";
        } else if (imageFile.size > 10 * 1024 * 1024) {
          errors.image = "Ảnh sản phẩm không được vượt quá 10 MB.";
        } else if (!["image/jpeg", "image/png", "image/webp"].includes(imageFile.type)) {
          errors.image = "Ảnh sản phẩm phải là JPEG, PNG hoặc WebP.";
        }
        if (Object.keys(errors).length > 0) {
          throw new FieldError(errors);
        }

        let maDanhMuc = Number(f.maDanhMuc);
        if (f.maDanhMuc === "__new__") {
          const tenDanhMucMoi = f.tenDanhMucMoi?.trim();
          if (!tenDanhMucMoi)
            throw new FieldError({ tenDanhMucMoi: "Vui lòng nhập tên danh mục mới." });
          const category = raw(
            await send("/api/categories", "POST", {
              tenDanhMuc: tenDanhMucMoi,
              maCuaHang: Number(f.maCuaHang),
            }),
          );
          maDanhMuc = num(category.maDanhMuc);
          setCategoryRows((rows) => [...rows, category]);
        }
        const hinhAnh = await uploadImage(imageFile as File);
        const created = raw(
          await send("/api/products", "POST", {
            ...f,
            imageFile: undefined,
            tenDanhMucMoi: undefined,
            hinhAnh,
            maDanhMuc,
            maCuaHang: Number(f.maCuaHang),
            giaGoc: Number(f.giaGoc),
          }),
        );
        setSellerProductPage(1);
        setNotice("Đã tạo sản phẩm. Nhập lô hàng để bắt đầu đăng bán.");
        await refreshPrivate(1);
        setNewLotProductId(num(created.maSanPham));
        setModal("lot");
        return;
      }
      if (modal === "lot") {
        const errors: Record<string, string> = {};
        if (!f.maSanPham) {
          errors.maSanPham = "Vui lòng chọn sản phẩm.";
        }
        const qty = Number(f.soLuongNhap);
        if (!f.soLuongNhap || isNaN(qty) || !Number.isInteger(qty) || qty < 1) {
          errors.soLuongNhap = "Số lượng nhập kho phải là số nguyên từ 1 trở lên.";
        }
        if (!f.hanSuDung) {
          errors.hanSuDung = "Vui lòng chọn hạn sử dụng.";
        } else {
          const expDate = new Date(f.hanSuDung).getTime();
          if (isNaN(expDate) || expDate <= Date.now()) {
            errors.hanSuDung = "Hạn sử dụng của lô hàng phải ở tương lai.";
          }
        }
        if (f.ngaySanXuat) {
          const mfgDate = new Date(f.ngaySanXuat).getTime();
          if (isNaN(mfgDate) || mfgDate > Date.now()) {
            errors.ngaySanXuat = "Ngày sản xuất không thể ở tương lai.";
          }
        }
        const minDisc = Number(f.phanTramGiamToiThieu ?? 0);
        const maxDisc = Number(f.phanTramGiamToiDa ?? 50);
        if (minDisc < 0 || minDisc > 100) {
          errors.phanTramGiamToiThieu = "Mức giảm tối thiểu phải từ 0% đến 100%.";
        }
        if (maxDisc < 0 || maxDisc > 100) {
          errors.phanTramGiamToiDa = "Mức giảm tối đa phải từ 0% đến 100%.";
        }
        if (minDisc > maxDisc) {
          errors.phanTramGiamToiThieu = "Mức giảm tối thiểu không được lớn hơn mức giảm tối đa.";
        }
        if (Object.keys(errors).length > 0) {
          throw new FieldError(errors);
        }

        await send("/api/lots", "POST", {
          ...f,
          maSanPham: Number(f.maSanPham),
          soLuongNhap: Number(f.soLuongNhap),
          phanTramGiamToiThieu: minDisc,
          phanTramGiamToiDa: maxDisc,
          ngayNhap: new Date().toISOString(),
          ngaySanXuat: f.ngaySanXuat
            ? new Date(f.ngaySanXuat).toISOString()
            : null,
          hanSuDung: new Date(f.hanSuDung).toISOString(),
        });
        setNewLotProductId(0);
      }
      if (modal === "password") {
        const errors: Record<string, string> = {};
        const oldPass = str(f.oldPassword);
        const newPass = str(f.newPassword);
        const confirmPass = str(f.confirmPassword);

        if (!oldPass) {
          errors.oldPassword = "Vui lòng nhập mật khẩu hiện tại.";
        }
        if (!newPass) {
          errors.newPassword = "Vui lòng nhập mật khẩu mới.";
        } else if (newPass.length < 8) {
          errors.newPassword = "Mật khẩu mới phải có ít nhất 8 ký tự.";
        } else if (new TextEncoder().encode(newPass).length > 72) {
          errors.newPassword = "Mật khẩu không được vượt quá 72 byte.";
        } else if (newPass === oldPass) {
          errors.newPassword = "Mật khẩu mới không được trùng với mật khẩu hiện tại.";
        }
        if (!confirmPass) {
          errors.confirmPassword = "Vui lòng xác nhận lại mật khẩu mới.";
        } else if (newPass !== confirmPass) {
          errors.confirmPassword = "Mật khẩu xác nhận chưa khớp.";
        }
        if (Object.keys(errors).length > 0) {
          throw new FieldError(errors);
        }

        await send("/api/profile/password", "PUT", {
          currentPassword: f.oldPassword,
          newPassword: f.newPassword,
        });
      }
      setModal(null);
      setNotice("Đã lưu thành công.");
      await refreshPrivate();
    });
  }
  return { saveModal };
}
