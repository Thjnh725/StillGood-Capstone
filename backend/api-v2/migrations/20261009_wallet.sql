-- Seller wallet: cached balance + append-only ledger + withdrawal requests.
-- See FINANCE_AND_DISPUTES_SPEC.md §2-3. This MVP books a reduced LoaiBut
-- set (TAM_GIU_DOANH_THU, HOA_HONG, PHI_THANH_TOAN, TRU_HOAN_TIEN,
-- GIAI_PHONG, RUT_TIEN) and skips the separate CauHinhHoaHong/KyDoiSoat
-- tables — commission rate is a single global config value, and settlement
-- is "withdraw on request" rather than a batched weekly cycle. Both are
-- documented simplifications, not oversights; see the comment on
-- WalletService for the full rationale.
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.ViCuaHang', 'U') IS NULL
CREATE TABLE dbo.ViCuaHang (
    MaCuaHang INT CONSTRAINT PK_ViCuaHang PRIMARY KEY CONSTRAINT FK_ViCuaHang_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    SoDuKhaDung DECIMAL(18,2) NOT NULL CONSTRAINT DF_ViCH_Kha DEFAULT (0),
    SoDuTamGiu DECIMAL(18,2) NOT NULL CONSTRAINT DF_ViCH_Giu DEFAULT (0),
    CapNhatLuc DATETIME2(0) NOT NULL CONSTRAINT DF_ViCH_Luc DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_ViCH_So CHECK (SoDuKhaDung >= 0)
);
GO

IF OBJECT_ID('dbo.SoCaiVi', 'U') IS NULL
CREATE TABLE dbo.SoCaiVi (
    MaButToan BIGINT IDENTITY(1,1) CONSTRAINT PK_SoCaiVi PRIMARY KEY,
    MaCuaHang INT NOT NULL CONSTRAINT FK_SoCai_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    LoaiBut VARCHAR(30) NOT NULL,
    SoTien DECIMAL(18,2) NOT NULL,
    MaDonHang INT NULL CONSTRAINT FK_SoCai_DonHang REFERENCES dbo.DonHang(MaDonHang),
    MaHoanTien BIGINT NULL CONSTRAINT FK_SoCai_HoanTien REFERENCES dbo.HoanTien(MaHoanTien),
    MaRutTien INT NULL,
    GhiChu NVARCHAR(500) NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_SoCai_Luc DEFAULT (SYSUTCDATETIME())
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SoCaiVi_MaDonHang_LoaiBut' AND object_id = OBJECT_ID('dbo.SoCaiVi'))
CREATE UNIQUE INDEX IX_SoCaiVi_MaDonHang_LoaiBut ON dbo.SoCaiVi(MaDonHang, LoaiBut) WHERE MaDonHang IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SoCaiVi_MaCuaHang' AND object_id = OBJECT_ID('dbo.SoCaiVi'))
CREATE INDEX IX_SoCaiVi_MaCuaHang ON dbo.SoCaiVi(MaCuaHang, ThoiGian DESC);
GO

IF OBJECT_ID('dbo.RutTien', 'U') IS NULL
CREATE TABLE dbo.RutTien (
    MaRutTien INT IDENTITY(1,1) CONSTRAINT PK_RutTien PRIMARY KEY,
    MaCuaHang INT NOT NULL CONSTRAINT FK_RutTien_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    SoTien DECIMAL(18,2) NOT NULL CONSTRAINT CK_RutTien_So CHECK (SoTien > 0),
    TaiKhoanNganHang NVARCHAR(200) NOT NULL,
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_RutTien_TT DEFAULT ('CHO_DUYET'),
    GhiChu NVARCHAR(500) NULL,
    ThoiGianYeuCau DATETIME2(0) NOT NULL CONSTRAINT DF_RutTien_Luc DEFAULT (SYSUTCDATETIME()),
    ThoiGianXuLy DATETIME2(0) NULL,
    MaNhanVienXuLy INT NULL,
    CONSTRAINT CK_RutTien_TT CHECK (TrangThai IN ('CHO_DUYET', 'DA_CHI', 'TU_CHOI'))
);
GO
