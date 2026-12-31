-- Promotion funding + settlement snapshot + voucher reservation lifecycle.
-- Idempotent and additive: every new column is NOT NULL with a default (or
-- nullable) so existing rows/orders keep reading, and nothing is dropped
-- except one unique index that is replaced by a wider one.
--
-- What this adds
--  * KhuyenMai          : TenChuongTrinh, NguonTaiTro (SELLER|PLATFORM|SHARED), TyLeNguoiBanChiu, SoLuongDangGiu
--  * SuDungKhuyenMai    : TrangThai (RESERVED|USED|RELEASED) + the seller/platform split of SoTienGiam.
--                         This is the per-order promotion allocation row.
--  * DonHang            : GiamGiaNguoiBan / GiamGiaSan (GiamGia = sum of both)
--  * ChiTietDonHang     : GiamGiaNguoiBan / GiamGiaSan allocated to the line (line total, not per unit)
--  * SoCaiSan           : platform-side ledger (subsidy paid, commission earned) so the money the
--                         platform funds never disappears from the books.
--
-- Existing data
--  * Old vouchers are back-filled from PhamVi: CUA_HANG => SELLER 100%, SAN => PLATFORM 0%.
--  * Old SuDungKhuyenMai rows were counted at checkout and never released, so they become USED.
--  * Orders that already carry GiamGia get the same seller/platform split derived from the voucher
--    that produced it. Orders already COMPLETED are NOT re-settled: their SoCaiVi rows stay exactly
--    as booked (WalletService.CreditCompleted is guarded by TAM_GIU_DOANH_THU). Only orders that
--    complete after this migration use the new settlement.
SET QUOTED_IDENTIFIER ON;
GO

-- ---------------------------------------------------------------- KhuyenMai
IF COL_LENGTH('dbo.KhuyenMai', 'TenChuongTrinh') IS NULL
    ALTER TABLE dbo.KhuyenMai ADD TenChuongTrinh NVARCHAR(100) NULL;
GO
IF COL_LENGTH('dbo.KhuyenMai', 'NguonTaiTro') IS NULL
    ALTER TABLE dbo.KhuyenMai ADD NguonTaiTro VARCHAR(10) NOT NULL CONSTRAINT DF_KhuyenMai_NguonTaiTro DEFAULT ('SELLER');
GO
IF COL_LENGTH('dbo.KhuyenMai', 'TyLeNguoiBanChiu') IS NULL
    ALTER TABLE dbo.KhuyenMai ADD TyLeNguoiBanChiu DECIMAL(5,2) NOT NULL CONSTRAINT DF_KhuyenMai_TyLeNguoiBanChiu DEFAULT (100);
GO
IF COL_LENGTH('dbo.KhuyenMai', 'SoLuongDangGiu') IS NULL
    ALTER TABLE dbo.KhuyenMai ADD SoLuongDangGiu INT NOT NULL CONSTRAINT DF_KhuyenMai_SoLuongDangGiu DEFAULT (0);
GO
UPDATE dbo.KhuyenMai SET NguonTaiTro = 'PLATFORM', TyLeNguoiBanChiu = 0 WHERE PhamVi = 'SAN';
UPDATE dbo.KhuyenMai SET NguonTaiTro = 'SELLER', TyLeNguoiBanChiu = 100 WHERE PhamVi = 'CUA_HANG';
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_NguonTaiTro')
    ALTER TABLE dbo.KhuyenMai ADD CONSTRAINT CK_KhuyenMai_NguonTaiTro CHECK (
        NguonTaiTro IN ('SELLER', 'PLATFORM', 'SHARED') AND TyLeNguoiBanChiu BETWEEN 0 AND 100
        AND ((NguonTaiTro = 'SELLER' AND TyLeNguoiBanChiu = 100) OR (NguonTaiTro = 'PLATFORM' AND TyLeNguoiBanChiu = 0) OR NguonTaiTro = 'SHARED'));
GO
-- A shop code is always seller funded, a platform code never is (SHARED is reserved for later).
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_PhamViNguon')
    ALTER TABLE dbo.KhuyenMai ADD CONSTRAINT CK_KhuyenMai_PhamViNguon CHECK (
        (PhamVi = 'CUA_HANG' AND NguonTaiTro = 'SELLER') OR (PhamVi = 'SAN' AND NguonTaiTro IN ('PLATFORM', 'SHARED')));
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_SoLuongDangGiu')
    ALTER TABLE dbo.KhuyenMai ADD CONSTRAINT CK_KhuyenMai_SoLuongDangGiu CHECK (SoLuongDangGiu >= 0 AND SoLuongDaDung >= 0);
GO

-- ---------------------------------------------------------------- SuDungKhuyenMai
IF COL_LENGTH('dbo.SuDungKhuyenMai', 'TrangThai') IS NULL
    ALTER TABLE dbo.SuDungKhuyenMai ADD TrangThai VARCHAR(10) NOT NULL CONSTRAINT DF_SuDung_TrangThai DEFAULT ('USED');
GO
IF COL_LENGTH('dbo.SuDungKhuyenMai', 'SoTienGiamNguoiBan') IS NULL
    ALTER TABLE dbo.SuDungKhuyenMai ADD SoTienGiamNguoiBan DECIMAL(18,2) NOT NULL CONSTRAINT DF_SuDung_GiamNguoiBan DEFAULT (0);
GO
IF COL_LENGTH('dbo.SuDungKhuyenMai', 'SoTienGiamSan') IS NULL
    ALTER TABLE dbo.SuDungKhuyenMai ADD SoTienGiamSan DECIMAL(18,2) NOT NULL CONSTRAINT DF_SuDung_GiamSan DEFAULT (0);
GO
IF COL_LENGTH('dbo.SuDungKhuyenMai', 'CapNhatLuc') IS NULL
    ALTER TABLE dbo.SuDungKhuyenMai ADD CapNhatLuc DATETIME2(0) NULL;
GO
-- Back-fill the split of rows that predate this migration (SoTienGiam is untouched).
UPDATE s SET SoTienGiamNguoiBan = CASE WHEN k.PhamVi = 'CUA_HANG' THEN s.SoTienGiam ELSE 0 END,
             SoTienGiamSan      = CASE WHEN k.PhamVi = 'SAN' THEN s.SoTienGiam ELSE 0 END
FROM dbo.SuDungKhuyenMai s JOIN dbo.KhuyenMai k ON k.MaKhuyenMai = s.MaKhuyenMai
WHERE s.SoTienGiamNguoiBan = 0 AND s.SoTienGiamSan = 0 AND s.SoTienGiam > 0;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_SuDung_TrangThai')
    ALTER TABLE dbo.SuDungKhuyenMai ADD CONSTRAINT CK_SuDung_TrangThai CHECK (TrangThai IN ('RESERVED', 'USED', 'RELEASED'));
GO
-- One order can now carry one shop code AND one platform code, so uniqueness
-- moves from "one usage per order" to "one usage per order per voucher".
-- Done in ONE transaction: create the new unique index first, then drop the old one, so there is never a
-- moment without uniqueness protection and a failure leaves the old index untouched. (The new key is a
-- superset of the old one, so existing rows cannot violate it.)
BEGIN TRY
    BEGIN TRANSACTION;
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SuDungKhuyenMai_DonHang_KhuyenMai' AND object_id = OBJECT_ID('dbo.SuDungKhuyenMai'))
        CREATE UNIQUE INDEX IX_SuDungKhuyenMai_DonHang_KhuyenMai ON dbo.SuDungKhuyenMai(MaDonHang, MaKhuyenMai);
    IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SuDungKhuyenMai_MaDonHang' AND object_id = OBJECT_ID('dbo.SuDungKhuyenMai'))
        DROP INDEX IX_SuDungKhuyenMai_MaDonHang ON dbo.SuDungKhuyenMai;
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

-- ---------------------------------------------------------------- DonHang
IF COL_LENGTH('dbo.DonHang', 'GiamGiaNguoiBan') IS NULL
    ALTER TABLE dbo.DonHang ADD GiamGiaNguoiBan DECIMAL(18,2) NOT NULL CONSTRAINT DF_DonHang_GiamGiaNguoiBan DEFAULT (0);
GO
IF COL_LENGTH('dbo.DonHang', 'GiamGiaSan') IS NULL
    ALTER TABLE dbo.DonHang ADD GiamGiaSan DECIMAL(18,2) NOT NULL CONSTRAINT DF_DonHang_GiamGiaSan DEFAULT (0);
GO
UPDATE o SET GiamGiaNguoiBan = x.NguoiBan, GiamGiaSan = x.San
FROM dbo.DonHang o
JOIN (SELECT MaDonHang, SUM(SoTienGiamNguoiBan) NguoiBan, SUM(SoTienGiamSan) San FROM dbo.SuDungKhuyenMai GROUP BY MaDonHang) x ON x.MaDonHang = o.MaDonHang
WHERE o.GiamGia > 0 AND o.GiamGiaNguoiBan = 0 AND o.GiamGiaSan = 0;
-- Safety net so the CHECK below can never reject a later UPDATE of an old row: a discount with no
-- usage record to explain it is attributed to the seller, matching the old "shop code" default.
UPDATE dbo.DonHang SET GiamGiaNguoiBan = GiamGia - GiamGiaSan WHERE GiamGiaNguoiBan + GiamGiaSan <> GiamGia;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DonHang_GiamGiaTach')
    ALTER TABLE dbo.DonHang WITH NOCHECK ADD CONSTRAINT CK_DonHang_GiamGiaTach CHECK (
        GiamGiaNguoiBan >= 0 AND GiamGiaSan >= 0 AND GiamGiaNguoiBan + GiamGiaSan = GiamGia);
GO

-- ---------------------------------------------------------------- ChiTietDonHang
IF COL_LENGTH('dbo.ChiTietDonHang', 'GiamGiaNguoiBan') IS NULL
    ALTER TABLE dbo.ChiTietDonHang ADD GiamGiaNguoiBan DECIMAL(18,2) NOT NULL CONSTRAINT DF_CTDH_GiamGiaNguoiBan DEFAULT (0);
GO
IF COL_LENGTH('dbo.ChiTietDonHang', 'GiamGiaSan') IS NULL
    ALTER TABLE dbo.ChiTietDonHang ADD GiamGiaSan DECIMAL(18,2) NOT NULL CONSTRAINT DF_CTDH_GiamGiaSan DEFAULT (0);
GO
-- Line-level allocation of pre-existing discounted orders: proportional to the line value, with the
-- rounding remainder given to the line with the highest MaChiTietDonHang so the lines add up exactly.
;WITH lines AS (
    SELECT c.MaChiTietDonHang, c.MaDonHang, c.DonGia * c.SoLuong AS GiaTri, o.GiamGiaNguoiBan AS NB, o.GiamGiaSan AS S, o.TienHang,
           ROW_NUMBER() OVER (PARTITION BY c.MaDonHang ORDER BY c.MaChiTietDonHang DESC) AS rn
    FROM dbo.ChiTietDonHang c JOIN dbo.DonHang o ON o.MaDonHang = c.MaDonHang
    WHERE o.GiamGia > 0 AND o.TienHang > 0 AND c.GiamGiaNguoiBan = 0 AND c.GiamGiaSan = 0
), base AS (
    SELECT *, ROUND(NB * GiaTri / TienHang, 0) AS nb0, ROUND(S * GiaTri / TienHang, 0) AS s0,
           SUM(ROUND(NB * GiaTri / TienHang, 0)) OVER (PARTITION BY MaDonHang) AS nbSum,
           SUM(ROUND(S * GiaTri / TienHang, 0)) OVER (PARTITION BY MaDonHang) AS sSum
    FROM lines
)
UPDATE c SET GiamGiaNguoiBan = b.nb0 + CASE WHEN b.rn = 1 THEN b.NB - b.nbSum ELSE 0 END,
             GiamGiaSan = b.s0 + CASE WHEN b.rn = 1 THEN b.S - b.sSum ELSE 0 END
FROM dbo.ChiTietDonHang c JOIN base b ON b.MaChiTietDonHang = c.MaChiTietDonHang;
GO

-- ---------------------------------------------------------------- SoCaiSan (platform ledger)
IF OBJECT_ID('dbo.SoCaiSan', 'U') IS NULL
CREATE TABLE dbo.SoCaiSan (
    MaButToan BIGINT IDENTITY(1,1) CONSTRAINT PK_SoCaiSan PRIMARY KEY,
    LoaiBut VARCHAR(30) NOT NULL,
    -- From the platform's point of view: positive = money in, negative = money out.
    SoTien DECIMAL(18,2) NOT NULL,
    MaDonHang INT NULL CONSTRAINT FK_SoCaiSan_DonHang REFERENCES dbo.DonHang(MaDonHang),
    MaCuaHang INT NULL CONSTRAINT FK_SoCaiSan_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    MaKhuyenMai INT NULL CONSTRAINT FK_SoCaiSan_KhuyenMai REFERENCES dbo.KhuyenMai(MaKhuyenMai),
    MaHoanTien BIGINT NULL CONSTRAINT FK_SoCaiSan_HoanTien REFERENCES dbo.HoanTien(MaHoanTien),
    GhiChu NVARCHAR(500) NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_SoCaiSan_ThoiGian DEFAULT (SYSUTCDATETIME())
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SoCaiSan_MaDonHang' AND object_id = OBJECT_ID('dbo.SoCaiSan'))
CREATE INDEX IX_SoCaiSan_MaDonHang ON dbo.SoCaiSan(MaDonHang, LoaiBut);
GO
-- Same double-booking guard the seller ledger has: one platform line per (order, type) for order-level
-- lines. Refund lines carry MaHoanTien instead of MaDonHang, so partial refunds never collide.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiSan_DonHang_LoaiBut' AND object_id = OBJECT_ID('dbo.SoCaiSan'))
CREATE UNIQUE INDEX UX_SoCaiSan_DonHang_LoaiBut ON dbo.SoCaiSan(MaDonHang, LoaiBut) WHERE MaDonHang IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SoCaiSan_MaHoanTien' AND object_id = OBJECT_ID('dbo.SoCaiSan'))
CREATE INDEX IX_SoCaiSan_MaHoanTien ON dbo.SoCaiSan(MaHoanTien) WHERE MaHoanTien IS NOT NULL;
GO

-- ---------------------------------------------------------------- Counter repair
-- Usage that was counted but belongs to an order that is already CANCELLED never gets released by old
-- code. Return those slots once, then mark the row RELEASED so the new lifecycle starts consistent.
UPDATE k SET SoLuongDaDung = CASE WHEN k.SoLuongDaDung - r.SoNhom < 0 THEN 0 ELSE k.SoLuongDaDung - r.SoNhom END
FROM dbo.KhuyenMai k
JOIN (SELECT s.MaKhuyenMai, COUNT(DISTINCT s.MaNhomDonHang) SoNhom
      FROM dbo.SuDungKhuyenMai s JOIN dbo.DonHang o ON o.MaDonHang = s.MaDonHang
      WHERE s.TrangThai = 'USED' AND o.TrangThaiDonHang = 'CANCELLED'
        AND NOT EXISTS (SELECT 1 FROM dbo.SuDungKhuyenMai s2 JOIN dbo.DonHang o2 ON o2.MaDonHang = s2.MaDonHang
                        WHERE s2.MaKhuyenMai = s.MaKhuyenMai AND s2.MaNhomDonHang = s.MaNhomDonHang AND o2.TrangThaiDonHang <> 'CANCELLED')
      GROUP BY s.MaKhuyenMai) r ON r.MaKhuyenMai = k.MaKhuyenMai;
UPDATE s SET TrangThai = 'RELEASED', CapNhatLuc = SYSUTCDATETIME()
FROM dbo.SuDungKhuyenMai s JOIN dbo.DonHang o ON o.MaDonHang = s.MaDonHang
WHERE s.TrangThai = 'USED' AND o.TrangThaiDonHang = 'CANCELLED';
GO

-- ---------------------------------------------------------------- Refund ledger idempotency
-- A refund may be booked in each ledger at most once per line type. This makes a replayed or concurrent
-- "refund succeeded" unable to double-debit the seller or double-reverse the platform, whatever the app does.
-- The indexes are only created when no duplicates already exist (so the script can never fail on old data);
-- if a duplicate is found it is reported and the index is skipped for a human to look at.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiSan_HoanTien_LoaiBut' AND object_id = OBJECT_ID('dbo.SoCaiSan'))
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.SoCaiSan WHERE MaHoanTien IS NOT NULL GROUP BY MaHoanTien, LoaiBut HAVING COUNT(*) > 1)
        PRINT 'WARNING: duplicate SoCaiSan refund lines exist; UX_SoCaiSan_HoanTien_LoaiBut NOT created.';
    ELSE
        CREATE UNIQUE INDEX UX_SoCaiSan_HoanTien_LoaiBut ON dbo.SoCaiSan(MaHoanTien, LoaiBut) WHERE MaHoanTien IS NOT NULL;
END
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiVi_HoanTien_LoaiBut' AND object_id = OBJECT_ID('dbo.SoCaiVi'))
BEGIN
    IF EXISTS (SELECT 1 FROM dbo.SoCaiVi WHERE MaHoanTien IS NOT NULL GROUP BY MaHoanTien, LoaiBut HAVING COUNT(*) > 1)
        PRINT 'WARNING: duplicate SoCaiVi refund lines exist; UX_SoCaiVi_HoanTien_LoaiBut NOT created.';
    ELSE
        CREATE UNIQUE INDEX UX_SoCaiVi_HoanTien_LoaiBut ON dbo.SoCaiVi(MaHoanTien, LoaiBut) WHERE MaHoanTien IS NOT NULL;
END
GO
