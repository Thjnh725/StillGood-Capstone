-- Run once to add store contact info shown to buyers picking up in-store.
-- Additive, nullable, no backfill needed.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF COL_LENGTH('dbo.CuaHang', 'Hotline') IS NULL
    ALTER TABLE dbo.CuaHang ADD Hotline NVARCHAR(20) NULL;
GO
IF COL_LENGTH('dbo.CuaHang', 'GioLamViec') IS NULL
    ALTER TABLE dbo.CuaHang ADD GioLamViec NVARCHAR(100) NULL;
GO
COMMIT;
