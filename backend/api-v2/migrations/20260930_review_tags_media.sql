-- Run once to add review category tags and image/video distinction.
-- Additive; existing review images backfilled as IMAGE, then locked NOT NULL.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF COL_LENGTH('dbo.DanhGiaSanPham', 'TagPhanLoai') IS NULL
    ALTER TABLE dbo.DanhGiaSanPham ADD TagPhanLoai NVARCHAR(100) NULL;
GO
IF COL_LENGTH('dbo.HinhAnhDanhGia', 'LoaiMedia') IS NULL
    ALTER TABLE dbo.HinhAnhDanhGia ADD LoaiMedia VARCHAR(10) NULL;
GO
UPDATE dbo.HinhAnhDanhGia SET LoaiMedia = 'IMAGE' WHERE LoaiMedia IS NULL;
GO
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.HinhAnhDanhGia') AND name = 'LoaiMedia' AND is_nullable = 1)
    ALTER TABLE dbo.HinhAnhDanhGia ALTER COLUMN LoaiMedia VARCHAR(10) NOT NULL;
GO
COMMIT;
