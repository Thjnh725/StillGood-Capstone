/* ROLLBACK for 20261022_freeship_vouchers.sql — DO NOT RUN AUTOMATICALLY.
   Prefer rolling FORWARD: the migration is additive and the previous API build runs fine against it.
   Refuses to run while any FREESHIP voucher exists or any order carries a shipping subsidy, because dropping
   the columns would silently erase what the platform paid. */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO
IF EXISTS (SELECT 1 FROM dbo.KhuyenMai WHERE LoaiUuDai = 'FREESHIP')
   OR EXISTS (SELECT 1 FROM dbo.DonHang WHERE GiamPhiVanChuyen > 0)
   OR EXISTS (SELECT 1 FROM dbo.SuDungKhuyenMai WHERE SoTienGiamPhiVanChuyen > 0)
BEGIN
    RAISERROR('Free-shipping vouchers or shipping subsidies exist. Deactivate the vouchers and keep the columns instead of rolling back.', 16, 1);
    RETURN;
END
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_SuDung_GiamPhiVanChuyen') ALTER TABLE dbo.SuDungKhuyenMai DROP CONSTRAINT CK_SuDung_GiamPhiVanChuyen;
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_SuDung_GiamPhiVanChuyen') ALTER TABLE dbo.SuDungKhuyenMai DROP CONSTRAINT DF_SuDung_GiamPhiVanChuyen;
IF COL_LENGTH('dbo.SuDungKhuyenMai', 'SoTienGiamPhiVanChuyen') IS NOT NULL ALTER TABLE dbo.SuDungKhuyenMai DROP COLUMN SoTienGiamPhiVanChuyen;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DonHang_GiamPhiVanChuyen') ALTER TABLE dbo.DonHang DROP CONSTRAINT CK_DonHang_GiamPhiVanChuyen;
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_DonHang_GiamPhiVanChuyen') ALTER TABLE dbo.DonHang DROP CONSTRAINT DF_DonHang_GiamPhiVanChuyen;
IF COL_LENGTH('dbo.DonHang', 'GiamPhiVanChuyen') IS NOT NULL ALTER TABLE dbo.DonHang DROP COLUMN GiamPhiVanChuyen;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_FreeshipSan') ALTER TABLE dbo.KhuyenMai DROP CONSTRAINT CK_KhuyenMai_FreeshipSan;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_LoaiUuDai') ALTER TABLE dbo.KhuyenMai DROP CONSTRAINT CK_KhuyenMai_LoaiUuDai;
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_KhuyenMai_LoaiUuDai') ALTER TABLE dbo.KhuyenMai DROP CONSTRAINT DF_KhuyenMai_LoaiUuDai;
IF COL_LENGTH('dbo.KhuyenMai', 'LoaiUuDai') IS NOT NULL ALTER TABLE dbo.KhuyenMai DROP COLUMN LoaiUuDai;
GO
PRINT 'Free-shipping schema removed.';
GO
