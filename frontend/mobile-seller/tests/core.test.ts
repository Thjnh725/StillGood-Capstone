import { isRole, sessionFromLogin } from '../src/core/auth/session';
import { useSellerStore } from '../src/core/store/sellerStore';
import { expiryTag } from '../src/shared/utils/expiry';
import { money } from '../src/shared/utils/format';

describe('Seller Mobile Core & Auth', () => {
  it('identifies seller role correctly', () => {
    expect(isRole('Seller')).toBe(true);
    expect(isRole('Buyer')).toBe(true);
    expect(isRole('UnknownRole')).toBe(false);
  });

  it('parses valid seller session from login response', () => {
    const raw = {
      accessToken: 'jwt_mock_token_123',
      expiresAt: '2026-11-08T12:00:00Z',
      userId: 5,
      fullName: 'Chủ Cửa Hàng Q.6',
      email: 'seller5@stillgood.vn',
      role: 'Seller',
      trangThaiXetDuyet: 'APPROVED',
      lyDoTuChoi: null,
    };
    const session = sessionFromLogin(raw);
    expect(session.userId).toBe(5);
    expect(session.role).toBe('Seller');
    expect(session.accessToken).toBe('jwt_mock_token_123');
  });

  it('rejects invalid or missing role in session response', () => {
    expect(() =>
      sessionFromLogin({
        accessToken: 'jwt_mock_token',
        expiresAt: '2026-11-08T12:00:00Z',
        userId: 1,
        role: 'InvalidRole',
      }),
    ).toThrow();
  });
});

describe('Seller Store State & Active Management', () => {
  it('selects first store as activeStore when stores are loaded', () => {
    const mockStores = [
      {
        maCuaHang: 5,
        maNguoiBan: 5,
        tenCuaHang: 'Giải Cứu Thực Phẩm Quận 6',
        diaChi: 'Hậu Giang, Q.6',
        trangThaiHoatDong: 'ACTIVE',
        trangThaiXetDuyet: 'APPROVED',
      },
      {
        maCuaHang: 6,
        maNguoiBan: 5,
        tenCuaHang: 'Cửa hàng phụ',
        diaChi: 'Bình Tân',
        trangThaiHoatDong: 'ACTIVE',
        trangThaiXetDuyet: 'APPROVED',
      },
    ];

    useSellerStore.getState().setStores(mockStores);
    expect(useSellerStore.getState().activeStoreId).toBe(5);
    expect(useSellerStore.getState().activeStore?.tenCuaHang).toBe('Giải Cứu Thực Phẩm Quận 6');

    // Switch store
    useSellerStore.getState().setActiveStoreId(6);
    expect(useSellerStore.getState().activeStoreId).toBe(6);
    expect(useSellerStore.getState().activeStore?.tenCuaHang).toBe('Cửa hàng phụ');
  });
});

describe('Seller Utilities & Expiry Rules', () => {
  it('formats money in VND correctly', () => {
    expect(money(50000)).toContain('50.000');
    expect(money(0)).toContain('0');
  });

  it('computes expiry status accurately', () => {
    const now = Date.now();
    const urgentExp = new Date(now + 2 * 86_400_000).toISOString();
    const tag = expiryTag(urgentExp, now);
    expect(tag.tone).toBe('urgent');
    expect(tag.text).toContain('2 ngày');
  });
});

