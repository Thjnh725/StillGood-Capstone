-- Run once to add a per-lot unit of measure. Additive; existing lots are
-- backfilled from their product's DonViTinh, then the column is locked to NOT NULL.
-- Each step is its own GO batch: SQL Server binds a whole batch against the
-- schema as it exists before any statement in it runs, so a column added by
-- a conditional ALTER TABLE earlier in the same batch is not yet visible to
-- a later statement that references it.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF COL_LENGTH('dbo.LoSanPham', 'DonViTinh') IS NULL
    ALTER TABLE dbo.LoSanPham ADD DonViTinh NVARCHAR(50) NULL;
GO
UPDATE l
SET l.DonViTinh = p.DonViTinh
FROM dbo.LoSanPham l
JOIN dbo.SanPham p ON p.MaSanPham = l.MaSanPham
WHERE l.DonViTinh IS NULL;
GO
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.LoSanPham') AND name = 'DonViTinh' AND is_nullable = 1)
    ALTER TABLE dbo.LoSanPham ALTER COLUMN DonViTinh NVARCHAR(50) NOT NULL;
GO
COMMIT;
