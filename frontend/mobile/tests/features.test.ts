import { addressFromApi, addressesFromApi } from '../src/features/addresses/mappers/addressMappers';
import { addressSchema } from '../src/features/addresses/schemas/addressSchema';
import { loginSchema, registerSchema } from '../src/features/auth/schemas/authSchemas';
import { cartFromApi, groupByStore, payableTotal } from '../src/features/cart/mappers/cartMappers';
import { orderDetailFromApi, orderListFromApi, statusLabel } from '../src/features/orders/mappers/orderMappers';
import { productDetailFromApi, productPageFromApi } from '../src/features/products/mappers/productMappers';
import { apiTime, formatApiDate } from '../src/shared/utils/datetime';
import { expiryTag } from '../src/shared/utils/expiry';
import { money } from '../src/shared/utils/format';
import { resolveImageUrl } from '../src/shared/ui/RemoteImage';

describe('định dạng và thời gian', () => {
  it('money dùng dấu chấm ngăn nghìn và chữ đ', () => {
    expect(money(1250000)).toBe('1.250.000 đ');
    expect(money(0)).toBe('0 đ');
    expect(money(NaN)).toBe('0 đ');
  });

  it('chuỗi không có múi giờ được coi là UTC, không phải giờ máy', () => {
    expect(apiTime('2026-10-20T00:44:00')).toBe(Date.parse('2026-10-20T00:44:00Z'));
    expect(apiTime('2026-10-20T07:44:00+07:00')).toBe(Date.parse('2026-10-20T00:44:00Z'));
  });

  it('ngày thuần (DateOnly) giữ nguyên ngày', () => {
    expect(formatApiDate('2026-10-20')).toBe('20/10/2026');
  });

  it('expiryTag dùng ngưỡng 1/3/7/14 ngày', () => {
    const now = Date.parse('2026-01-01T00:00:00Z');
    const at = (h: number) => new Date(now + h * 3_600_000).toISOString();
    expect(expiryTag(at(-1), now).tone).toBe('expired');
    expect(expiryTag(at(5), now).text).toMatch(/dưới 24 giờ/);
    expect(expiryTag(at(48), now).tone).toBe('urgent');
    expect(expiryTag(at(24 * 6), now).tone).toBe('soon');
    expect(expiryTag(at(24 * 10), now).tone).toBe('approaching');
    expect(expiryTag(at(24 * 30), now).tone).toBe('normal');
    expect(expiryTag(undefined, now).tone).toBe('unknown');
  });

  it('resolveImageUrl giữ URL tuyệt đối và nối khóa tương đối với API V2', () => {
    expect(resolveImageUrl('https://cdn.x/a.png', 'http://api')).toBe('https://cdn.x/a.png');
    expect(resolveImageUrl('products/a.png', 'http://api')).toBe('http://api/api/files/images/products/a.png');
    expect(resolveImageUrl('/api/files/images/products/a.png', 'http://api')).toBe('http://api/api/files/images/products/a.png');
    expect(resolveImageUrl('', 'http://api')).toBeUndefined();
  });
});

describe('schema xác thực (khớp DTO của V2)', () => {
  const ok = { username: 'an.nguyen', fullName: 'Nguyễn An', email: 'an@x.vn', phoneNumber: '0912345678', password: 'matkhau123', confirmPassword: 'matkhau123' };

  it('đăng ký hợp lệ', () => {
    expect(registerSchema.safeParse(ok).success).toBe(true);
    expect(registerSchema.safeParse({ ...ok, phoneNumber: '+84912345678' }).success).toBe(true);
  });

  it.each([
    ['username', 'ab'],
    ['username', '_abc'],
    ['phoneNumber', '0212345678'],
    ['email', 'khong-phai-email'],
    ['password', 'ngan'],
  ])('từ chối %s = %s', (field, value) => {
    expect(registerSchema.safeParse({ ...ok, [field]: value, confirmPassword: field === 'password' ? value : ok.confirmPassword }).success).toBe(false);
  });

  it('từ chối mật khẩu nhập lại không khớp và mật khẩu quá 72 byte', () => {
    expect(registerSchema.safeParse({ ...ok, confirmPassword: 'khac' }).success).toBe(false);
    const long = 'é'.repeat(40);
    expect(registerSchema.safeParse({ ...ok, password: long, confirmPassword: long }).success).toBe(false);
  });

  it('đăng nhập cần cả hai trường', () => {
    expect(loginSchema.safeParse({ username: '', password: 'x' }).success).toBe(false);
    expect(loginSchema.safeParse({ username: 'an', password: 'x' }).success).toBe(true);
  });
});

describe('mapper sản phẩm theo schema V2', () => {
  it('danh sách phân trang', () => {
    const page = productPageFromApi({
      page: 2, pageSize: 20, total: 45,
      items: [{ maSanPham: 7, maCuaHang: 3, maDanhMuc: 1, tenSanPham: 'Sữa', tenDanhMuc: 'Sữa', giaGoc: 30000, hinhAnh: 'products/s.png', donViTinh: 'Hộp', soldCount: 4, diemDanhGiaTrungBinh: 4.5, soLuotDanhGia: 2 }],
    });
    expect(page.total).toBe(45);
    expect(page.items[0]).toMatchObject({ id: 7, storeId: 3, originalPrice: 30000, soldCount: 4, category: 'Sữa' });
  });

  it('danh sách phân trang nhận diện giaHienTai, phanTramGiamGia và hanSuDungGanNhat từ API V2 tối ưu', () => {
    const page = productPageFromApi({
      page: 1, pageSize: 20, total: 1,
      items: [{
        maSanPham: 7, maCuaHang: 3, maDanhMuc: 1, tenSanPham: 'Sữa', tenDanhMuc: 'Sữa',
        giaGoc: 30000, giaHienTai: 18000, phanTramGiamGia: 40, hanSuDungGanNhat: '2026-11-10T00:00:00',
        hinhAnh: 'products/s.png', donViTinh: 'Hộp', soldCount: 4, diemDanhGiaTrungBinh: 4.5, soLuotDanhGia: 2,
      }],
    });
    expect(page.items[0]).toMatchObject({
      id: 7,
      originalPrice: 30000,
      price: 18000,
      discount: 40,
      expiry: '2026-11-10T00:00:00',
    });
  });

  it('chi tiết: lô sắp theo giá tăng dần, giá lấy từ price.giaBan', () => {
    const d = productDetailFromApi({
      product: { maSanPham: 7, tenSanPham: 'Sữa', giaGoc: 30000, hinhAnh: 'a.png', moTa: 'Ngon', thuongHieu: 'X' },
      soldCount: 9,
      anhPhu: ['b.png'],
      lots: [
        { maLo: 11, hanSuDung: '2026-12-01T00:00:00', soLuongTon: 5, price: { giaGoc: 30000, giaBan: 20000, phanTramGiam: 33.33 } },
        { maLo: 10, hanSuDung: '2026-11-05T00:00:00', soLuongTon: 2, price: { giaGoc: 30000, giaBan: 12000, phanTramGiam: 60 } },
      ],
    });
    expect(d.soldCount).toBe(9);
    expect(d.images).toEqual(['a.png', 'b.png']);
    expect(d.lots.map((l) => l.id)).toEqual([10, 11]);
    expect(d.lots[0]).toMatchObject({ price: 12000, originalPrice: 30000, discount: 60 });
  });

  it('không có lô thì lots rỗng', () => {
    expect(productDetailFromApi({ product: { maSanPham: 1 }, lots: [] }).lots).toEqual([]);
  });
});

describe('mapper giỏ hàng', () => {
  const api = {
    items: [
      { maChiTietGioHang: 1, maLo: 10, soLuong: 2, maSanPham: 7, maCuaHang: 3, tenCuaHang: 'A', tenSanPham: 'Sữa', price: { giaBan: 12000, giaGoc: 30000, phanTramGiam: 60 }, available: true },
      { maChiTietGioHang: 2, maLo: 11, soLuong: 1, maSanPham: 8, maCuaHang: 3, tenCuaHang: 'A', tenSanPham: 'Bánh', price: { giaBan: 50000 }, available: false },
      { maChiTietGioHang: 3, maLo: 12, soLuong: 1, maSanPham: 9, maCuaHang: 4, tenCuaHang: 'B', tenSanPham: 'Trà', price: { giaBan: 8000 }, available: true },
    ],
    tongTien: 82000,
  };

  it('giỏ gắn với lô (maLo) và đọc maChiTietGioHang', () => {
    const cart = cartFromApi(api);
    expect(cart.lines[0]).toMatchObject({ cartItemId: 1, lotId: 10, quantity: 2, price: 12000 });
  });

  it('tổng thanh toán bỏ qua dòng không còn bán được', () => {
    expect(payableTotal(cartFromApi(api).lines)).toBe(2 * 12000 + 8000);
  });

  it('nhóm theo cửa hàng', () => {
    const groups = groupByStore(cartFromApi(api).lines);
    expect(groups.map((g) => [g.storeId, g.lines.length])).toEqual([[3, 2], [4, 1]]);
  });
});

describe('mapper đơn hàng', () => {
  it('danh sách là mảng trần', () => {
    const list = orderListFromApi([{ maDonHang: 5, maNhomDonHang: 'g', tongTien: 99000, trangThaiDonHang: 'PENDING_CONFIRMATION', trangThaiThanhToan: 'PAID', storeName: 'A', itemCount: 2, previewName: 'Sữa' }]);
    expect(list[0]).toMatchObject({ id: 5, total: 99000, itemCount: 2, storeName: 'A' });
    expect(statusLabel('PENDING_CONFIRMATION')).toBe('Chờ xác nhận');
    expect(statusLabel('LẠ')).toBe('LẠ');
  });

  it('chi tiết đọc order lồng nhau và items', () => {
    const d = orderDetailFromApi({
      order: { maDonHang: 5, tongTien: 99000, tienHang: 90000, phiVanChuyen: 9000, trangThaiDonHang: 'COMPLETED', trangThaiThanhToan: 'PAID', tenNguoiNhan: 'An', sdtNguoiNhan: '0912345678' },
      storeName: 'A',
      items: [{ maChiTietDonHang: 1, maLo: 10, maSanPham: 7, tenSanPhamSnapshot: 'Sữa', donGia: 45000, soLuong: 2, thanhTien: 90000, daDanhGia: true }],
      history: [{ trangThaiCu: 'PREPARING', trangThaiMoi: 'COMPLETED', thoiGian: '2026-10-20T00:00:00' }],
    });
    expect(d.order).toMatchObject({ id: 5, goodsAmount: 90000, shippingFee: 9000, receiverPhone: '0912345678' });
    expect(d.lines[0]).toMatchObject({ lineTotal: 90000, reviewed: true });
    expect(d.history[0]?.to).toBe('COMPLETED');
  });
});

describe('mapper và schema địa chỉ nhận hàng', () => {
  it('ánh xạ từ DiaChiNguoiMua DTO sang model Address', () => {
    const raw = {
      maDiaChi: 101,
      maNguoiMua: 1,
      diaChi: '123 Đường 3/2, Quận 10, TP.HCM',
      tenNguoiNhan: 'Phạm Thị Lan',
      sdt: '0911111111',
      macDinh: true,
      kinhDo: 106.667,
      viDo: 10.772,
    };
    const addr = addressFromApi(raw);
    expect(addr).toEqual({
      id: 101,
      buyerId: 1,
      address: '123 Đường 3/2, Quận 10, TP.HCM',
      recipientName: 'Phạm Thị Lan',
      phone: '0911111111',
      isDefault: true,
      longitude: 106.667,
      latitude: 10.772,
    });
  });

  it('addressesFromApi chuyển đổi mảng địa chỉ', () => {
    const list = addressesFromApi([
      { maDiaChi: 1, diaChi: 'A', tenNguoiNhan: 'B', sdt: '0911111111', macDinh: false },
      { maDiaChi: 2, diaChi: 'C', tenNguoiNhan: 'D', sdt: '0922222222', macDinh: true },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]?.isDefault).toBe(false);
    expect(list[1]?.isDefault).toBe(true);
  });

  it('addressSchema chấp nhận địa chỉ hợp lệ', () => {
    const valid = {
      recipientName: 'Nguyễn Văn A',
      phone: '0912345678',
      address: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM',
      isDefault: false,
    };
    expect(addressSchema.safeParse(valid).success).toBe(true);
  });

  it.each([
    ['recipientName', 'A'], // min 2
    ['phone', '123456789'], // not VN format
    ['phone', '0123456789'], // invalid prefix
    ['address', 'Nha'], // min 5
  ])('addressSchema từ chối trường %s không hợp lệ', (field, value) => {
    const base = {
      recipientName: 'Nguyễn Văn A',
      phone: '0912345678',
      address: '123 Nguyễn Huệ, Quận 1',
      isDefault: false,
    };
    const invalid = { ...base, [field]: value };
    expect(addressSchema.safeParse(invalid).success).toBe(false);
  });
});
