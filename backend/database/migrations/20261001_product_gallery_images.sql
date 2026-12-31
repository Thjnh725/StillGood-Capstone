-- Run once to add extra product gallery photos, in addition to
-- SanPham.HinhAnh which stays the cover photo used everywhere a single
-- thumbnail is needed. Additive; nothing existing changes.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF OBJECT_ID(N'dbo.HinhAnhSanPham', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.HinhAnhSanPham (
        MaHinhAnh INT IDENTITY(1,1) CONSTRAINT PK_HinhAnhSanPham PRIMARY KEY,
        MaSanPham INT NOT NULL,
        Url NVARCHAR(500) NOT NULL,
        ThuTu TINYINT NOT NULL CONSTRAINT DF_HinhAnhSanPham_ThuTu DEFAULT (0),
        CONSTRAINT FK_HinhAnhSanPham_SanPham FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham) ON DELETE CASCADE,
        CONSTRAINT UQ_HinhAnhSanPham UNIQUE (MaSanPham, Url)
    );
END;
GO
COMMIT;
