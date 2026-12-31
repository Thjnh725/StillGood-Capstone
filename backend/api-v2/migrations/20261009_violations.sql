-- Violation tracking + store lock state. See
-- FINANCE_AND_DISPUTES_SPEC.md §5. MucViPham/KhoaDen/SoLanTamKhoa are only
-- ever changed through an explicit admin action (ViolationService.Apply /
-- Unlock) — never written automatically — per §5.5 point 4: "hệ thống tự
-- đề xuất mức chế tài, admin xác nhận trước khi áp dụng".
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.ViPham', 'U') IS NULL
CREATE TABLE dbo.ViPham (
    MaViPham BIGINT IDENTITY(1,1) CONSTRAINT PK_ViPham PRIMARY KEY,
    MaCuaHang INT NOT NULL CONSTRAINT FK_ViPham_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    MaKhieuNai INT NULL CONSTRAINT FK_ViPham_KhieuNai REFERENCES dbo.KhieuNai(MaKhieuNai),
    Diem TINYINT NOT NULL,
    LoaiViPham VARCHAR(30) NOT NULL,
    GhiChu NVARCHAR(500) NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_ViPham_Luc DEFAULT (SYSUTCDATETIME())
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ViPham_MaCuaHang' AND object_id = OBJECT_ID('dbo.ViPham'))
CREATE INDEX IX_ViPham_MaCuaHang ON dbo.ViPham(MaCuaHang, ThoiGian DESC);
GO

IF COL_LENGTH('dbo.CuaHang', 'MucViPham') IS NULL
    ALTER TABLE dbo.CuaHang ADD MucViPham TINYINT NOT NULL CONSTRAINT DF_CuaHang_MucVP DEFAULT (0);
GO
IF COL_LENGTH('dbo.CuaHang', 'KhoaDen') IS NULL
    ALTER TABLE dbo.CuaHang ADD KhoaDen DATETIME2(0) NULL;
GO
IF COL_LENGTH('dbo.CuaHang', 'SoLanTamKhoa') IS NULL
    ALTER TABLE dbo.CuaHang ADD SoLanTamKhoa TINYINT NOT NULL CONSTRAINT DF_CuaHang_SoLanKhoa DEFAULT (0);
GO
IF COL_LENGTH('dbo.CuaHang', 'LyDoKhoa') IS NULL
    ALTER TABLE dbo.CuaHang ADD LyDoKhoa NVARCHAR(500) NULL;
GO
