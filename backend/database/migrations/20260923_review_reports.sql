-- Run once before deploying the feedback API. Additive; preserves existing reviews.
-- QUOTED_IDENTIFIER must be ON for the filtered index below; some clients
-- default it OFF, so it's set explicitly rather than relying on the caller.
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF OBJECT_ID(N'dbo.BaoCaoDanhGia', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.BaoCaoDanhGia (
        MaBaoCao INT IDENTITY PRIMARY KEY,
        MaDanhGia INT NOT NULL REFERENCES dbo.DanhGiaSanPham(MaDanhGia),
        MaNguoiMua INT NOT NULL REFERENCES dbo.NguoiMua(MaNguoiMua),
        LyDo NVARCHAR(1000) NOT NULL,
        TrangThai VARCHAR(20) NOT NULL DEFAULT 'SUBMITTED' CHECK (TrangThai IN ('SUBMITTED','KEPT','REMOVED')),
        MaNhanVien INT NULL REFERENCES dbo.NhanVien(MaNhanVien),
        KetQua NVARCHAR(1000) NULL,
        NgayTao DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        NgayXuLy DATETIME2 NULL
    );
    CREATE UNIQUE INDEX UX_BaoCaoDanhGia_Pending ON dbo.BaoCaoDanhGia(MaDanhGia, MaNguoiMua) WHERE TrangThai = 'SUBMITTED';
END;
COMMIT;
