-- Run once to persist the business type sellers already choose at registration
-- (was collected in the form but silently discarded). Additive, nullable, no backfill needed.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF COL_LENGTH('dbo.CuaHang', 'LoaiHinhKinhDoanh') IS NULL
    ALTER TABLE dbo.CuaHang ADD LoaiHinhKinhDoanh NVARCHAR(20) NULL;
GO
COMMIT;
