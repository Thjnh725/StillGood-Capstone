-- Run once to add an optional warehouse location field per lot. Additive,
-- nullable, no backfill needed.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF COL_LENGTH('dbo.LoSanPham', 'ViTriKho') IS NULL
    ALTER TABLE dbo.LoSanPham ADD ViTriKho NVARCHAR(100) NULL;
GO
COMMIT;
