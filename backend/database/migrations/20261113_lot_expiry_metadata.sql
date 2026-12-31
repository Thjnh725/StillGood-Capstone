-- Additive only: no defaults, backfill, HSD updates or inventory changes.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.LoSanPham', 'LoaiHanSuDung') IS NULL
    ALTER TABLE dbo.LoSanPham ADD LoaiHanSuDung VARCHAR(20) NULL;
IF COL_LENGTH('dbo.LoSanPham', 'NgayHanSuDungTrenNhan') IS NULL
    ALTER TABLE dbo.LoSanPham ADD NgayHanSuDungTrenNhan DATE NULL;
IF COL_LENGTH('dbo.LoSanPham', 'MaChinhSachHanSuDung') IS NULL
    ALTER TABLE dbo.LoSanPham ADD MaChinhSachHanSuDung VARCHAR(100) NULL;
COMMIT;
