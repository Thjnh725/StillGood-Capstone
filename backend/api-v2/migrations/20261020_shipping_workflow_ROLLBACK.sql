/* =====================================================================
   ROLLBACK for 20261020_shipping_workflow.sql — DO NOT RUN AUTOMATICALLY. Take a backup first.

   Prefer rolling forward. The migration is additive: the previous API build keeps running on the migrated
   schema, because every old shipment is still PhienBanQuyTrinh = 1 with the old statuses.
   This script is only for withdrawing the feature entirely, and it refuses to run if any v2 shipment exists
   (that would silently destroy logistics history).
   ===================================================================== */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO
DECLARE @IUnderstandThisDropsData BIT = 0;   -- change to 1 to proceed
IF @IUnderstandThisDropsData = 0
BEGIN
    PRINT 'Skipped (@IUnderstandThisDropsData = 0).';
    RETURN;
END
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'PhienBanQuyTrinh') IS NOT NULL
   AND EXISTS (SELECT 1 FROM dbo.DonGiaoTanNoi WHERE PhienBanQuyTrinh = 2)
BEGIN
    RAISERROR('ABORT: workflow v2 shipments exist. Nothing was changed.', 16, 1);
    RETURN;
END
IF OBJECT_ID('dbo.LanGiaoHang', 'U') IS NOT NULL AND EXISTS (SELECT 1 FROM dbo.LanGiaoHang)
BEGIN
    RAISERROR('ABORT: delivery attempts exist. Nothing was changed.', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;
IF OBJECT_ID('dbo.HopThuDiVanChuyen', 'U') IS NOT NULL DROP TABLE dbo.HopThuDiVanChuyen;
IF OBJECT_ID('dbo.BangChungGiaoHang', 'U') IS NOT NULL DROP TABLE dbo.BangChungGiaoHang;
IF OBJECT_ID('dbo.LanGiaoHang', 'U') IS NOT NULL DROP TABLE dbo.LanGiaoHang;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_LSVC_MaSuKien') DROP INDEX UX_LSVC_MaSuKien ON dbo.LichSuVanChuyen;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_LSVC_NguoiThucHien') ALTER TABLE dbo.LichSuVanChuyen DROP CONSTRAINT CK_LSVC_NguoiThucHien;
DECLARE @sql NVARCHAR(MAX) = N'';
SELECT @sql += 'ALTER TABLE dbo.LichSuVanChuyen DROP COLUMN ' + name + ';' FROM sys.columns
WHERE object_id = OBJECT_ID('dbo.LichSuVanChuyen') AND name IN ('MaSuKien', 'TrangThaiCu', 'LoaiNguoiThucHien', 'MaNguoiThucHien', 'MaLanGiao', 'MaLyDo');
EXEC sp_executesql @sql;

IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_DGTN_Pool') DROP INDEX IX_DGTN_Pool ON dbo.DonGiaoTanNoi;
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_DGTN_Shipper') DROP INDEX IX_DGTN_Shipper ON dbo.DonGiaoTanNoi;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_V2_Shipper') ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT CK_DGTN_V2_Shipper;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_COD') ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT CK_DGTN_COD;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_PhienBan') ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT CK_DGTN_PhienBan;
-- restore the original status set (rows only ever hold those values at this point)
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_TrangThai') ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT CK_DGTN_TrangThai;
ALTER TABLE dbo.DonGiaoTanNoi ADD CONSTRAINT CK_DGTN_TrangThai CHECK (TrangThaiVanChuyen IN ('WAITING_ASSIGNMENT','ASSIGNED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RETURNING','RETURNED'));
IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = 'FK_DGTN_Shipper') ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT FK_DGTN_Shipper;
DECLARE @drops NVARCHAR(MAX) = N'';
SELECT @drops += 'ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT ' + dc.name + '; ALTER TABLE dbo.DonGiaoTanNoi DROP COLUMN ' + c.name + ';'
FROM sys.default_constraints dc JOIN sys.columns c ON c.object_id = dc.parent_object_id AND c.column_id = dc.parent_column_id
WHERE dc.parent_object_id = OBJECT_ID('dbo.DonGiaoTanNoi') AND c.name IN ('PhienBanQuyTrinh', 'DaThuCOD');
EXEC sp_executesql @drops;
DECLARE @plain NVARCHAR(MAX) = N'';
SELECT @plain += 'ALTER TABLE dbo.DonGiaoTanNoi DROP COLUMN ' + name + ';' FROM sys.columns
WHERE object_id = OBJECT_ID('dbo.DonGiaoTanNoi') AND name IN ('MaShipper', 'ThoiGianSanSang', 'ThoiGianGanShipper', 'ThoiGianBatDauGiao', 'ThoiGianHenGiaoLai', 'ThoiGianBatDauHoan', 'ThoiGianHoanVe', 'ThoiGianXacNhanNhanHoan', 'SoTienDaThu', 'ThoiGianThuCOD');
EXEC sp_executesql @plain;
IF OBJECT_ID('dbo.NguoiGiaoHang', 'U') IS NOT NULL DROP TABLE dbo.NguoiGiaoHang;
COMMIT TRANSACTION;
PRINT 'Rolled back: shipping workflow v2 schema removed.';
