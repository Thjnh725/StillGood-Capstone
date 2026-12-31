-- Run once to add product weight, used to estimate shipping fees before a
-- carrier is assigned. Additive, nullable, no backfill needed.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF COL_LENGTH('dbo.SanPham', 'TrongLuongGram') IS NULL
    ALTER TABLE dbo.SanPham ADD TrongLuongGram INT NULL;
GO
COMMIT;
