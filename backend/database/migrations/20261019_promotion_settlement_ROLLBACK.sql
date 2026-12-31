/* =====================================================================
   ROLLBACK for 20261019_promotion_settlement.sql   —   DO NOT RUN AUTOMATICALLY.

   Prefer rolling FORWARD. The migration is additive, so the previous API build keeps working against the new
   schema with exactly one exception (Part A). Part B removes the new schema and is only for the case where
   the promotion/settlement feature must be withdrawn completely.

   Read docs: DEPLOY_PROMOTION_SETTLEMENT.md §10.
   ===================================================================== */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO

/* ---------------------------------------------------------------------
   PART A — let the PREVIOUS API build run against the migrated database.
   The old build writes DonHang.GiamGia without the seller/platform split, which CK_DonHang_GiamGiaTach
   would reject for any order that used a voucher. Everything else the old build does is compatible:
   new columns have defaults, SuDungKhuyenMai.TrangThai defaults to 'USED', the unique index is a superset.
   Nothing is deleted; run it, deploy the old API, and the new data stays intact for a later roll-forward.
   --------------------------------------------------------------------- */
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DonHang_GiamGiaTach')
    ALTER TABLE dbo.DonHang DROP CONSTRAINT CK_DonHang_GiamGiaTach;
GO
PRINT 'Part A done: the previous API build can now create voucher orders. (Re-run 20261019_promotion_settlement.sql to restore the constraint when rolling forward again; orders created meanwhile will be back-filled by it.)';
GO

/* ---------------------------------------------------------------------
   PART B — remove the new schema. DESTRUCTIVE: drops ledger/allocation data created since the migration.
   Refuses to run unless you set @IUnderstandThisDropsData = 1 AND no promotion-era money data exists that would
   be lost silently. Take a backup first (checklist step 1).
   --------------------------------------------------------------------- */
DECLARE @IUnderstandThisDropsData BIT = 0;   -- change to 1 to proceed
IF @IUnderstandThisDropsData = 0
BEGIN
    PRINT 'Part B skipped (@IUnderstandThisDropsData = 0).';
    RETURN;
END
IF EXISTS (SELECT 1 FROM dbo.SoCaiSan)
    PRINT 'WARNING: dbo.SoCaiSan holds platform ledger lines; they will be lost.';
IF EXISTS (SELECT 1 FROM dbo.SoCaiVi WHERE LoaiBut IN ('KHUYEN_MAI_NGUOI_BAN', 'HOAN_HOA_HONG'))
    PRINT 'WARNING: seller ledger lines of the new types exist; the wallet balances already include them and will NOT be recomputed by this script.';
IF EXISTS (SELECT 1 FROM dbo.SuDungKhuyenMai GROUP BY MaDonHang HAVING COUNT(*) > 1)
BEGIN
    RAISERROR('ABORT: an order carries more than one voucher (shop + platform). The old unique index on MaDonHang cannot be restored. Nothing was changed.', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;
-- indexes first
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiSan_HoanTien_LoaiBut') DROP INDEX UX_SoCaiSan_HoanTien_LoaiBut ON dbo.SoCaiSan;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiVi_HoanTien_LoaiBut') DROP INDEX UX_SoCaiVi_HoanTien_LoaiBut ON dbo.SoCaiVi;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SuDungKhuyenMai_DonHang_KhuyenMai') DROP INDEX IX_SuDungKhuyenMai_DonHang_KhuyenMai ON dbo.SuDungKhuyenMai;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SuDungKhuyenMai_MaDonHang')
    CREATE UNIQUE INDEX IX_SuDungKhuyenMai_MaDonHang ON dbo.SuDungKhuyenMai(MaDonHang);
IF OBJECT_ID('dbo.SoCaiSan', 'U') IS NOT NULL DROP TABLE dbo.SoCaiSan;

-- check constraints, then default constraints, then columns
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DonHang_GiamGiaTach') ALTER TABLE dbo.DonHang DROP CONSTRAINT CK_DonHang_GiamGiaTach;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_NguonTaiTro') ALTER TABLE dbo.KhuyenMai DROP CONSTRAINT CK_KhuyenMai_NguonTaiTro;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_PhamViNguon') ALTER TABLE dbo.KhuyenMai DROP CONSTRAINT CK_KhuyenMai_PhamViNguon;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_SoLuongDangGiu') ALTER TABLE dbo.KhuyenMai DROP CONSTRAINT CK_KhuyenMai_SoLuongDangGiu;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_SuDung_TrangThai') ALTER TABLE dbo.SuDungKhuyenMai DROP CONSTRAINT CK_SuDung_TrangThai;

-- vouchers still RESERVED would be counted as used again by the old code: fold the held slots back first
UPDATE dbo.KhuyenMai SET SoLuongDaDung = SoLuongDaDung + SoLuongDangGiu, SoLuongDangGiu = 0 WHERE SoLuongDangGiu > 0;

DECLARE @drops NVARCHAR(MAX) = N'';
SELECT @drops += 'ALTER TABLE dbo.' + t.name + ' DROP CONSTRAINT ' + dc.name + '; ALTER TABLE dbo.' + t.name + ' DROP COLUMN ' + c.name + ';'
FROM sys.default_constraints dc
JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
JOIN sys.tables t ON t.object_id = dc.parent_object_id
WHERE (t.name = 'KhuyenMai' AND c.name IN ('NguonTaiTro', 'TyLeNguoiBanChiu', 'SoLuongDangGiu'))
   OR (t.name = 'SuDungKhuyenMai' AND c.name IN ('TrangThai', 'SoTienGiamNguoiBan', 'SoTienGiamSan'))
   OR (t.name = 'DonHang' AND c.name IN ('GiamGiaNguoiBan', 'GiamGiaSan'))
   OR (t.name = 'ChiTietDonHang' AND c.name IN ('GiamGiaNguoiBan', 'GiamGiaSan'));
EXEC sp_executesql @drops;
-- nullable columns without defaults
IF COL_LENGTH('dbo.KhuyenMai', 'TenChuongTrinh') IS NOT NULL ALTER TABLE dbo.KhuyenMai DROP COLUMN TenChuongTrinh;
IF COL_LENGTH('dbo.SuDungKhuyenMai', 'CapNhatLuc') IS NOT NULL ALTER TABLE dbo.SuDungKhuyenMai DROP COLUMN CapNhatLuc;
COMMIT TRANSACTION;
PRINT 'Part B done: promotion/settlement schema removed.';
