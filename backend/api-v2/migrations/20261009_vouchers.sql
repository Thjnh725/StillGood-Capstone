-- Khuyến mãi / mã giảm giá — cấp sàn (admin tạo, PhamVi=SAN) và cấp cửa
-- hàng (seller tạo cho store của mình, PhamVi=CUA_HANG). DonHang.GiamGia đã
-- tồn tại sẵn trong schema (luôn =0 cho tới giờ, chưa có gì ghi vào) —
-- khuyến mãi là nơi đầu tiên thực sự dùng cột này.
SET QUOTED_IDENTIFIER ON;
GO

IF OBJECT_ID('dbo.KhuyenMai', 'U') IS NULL
CREATE TABLE dbo.KhuyenMai (
    MaKhuyenMai INT IDENTITY(1,1) CONSTRAINT PK_KhuyenMai PRIMARY KEY,
    Ma VARCHAR(30) NOT NULL,
    MoTa NVARCHAR(255) NULL,
    PhamVi VARCHAR(10) NOT NULL,
    MaCuaHang INT NULL CONSTRAINT FK_KhuyenMai_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    LoaiGiam VARCHAR(10) NOT NULL,
    GiaTri DECIMAL(18,2) NOT NULL,
    GiamToiDa DECIMAL(18,2) NULL,
    DonToiThieu DECIMAL(18,2) NOT NULL CONSTRAINT DF_KhuyenMai_DonToiThieu DEFAULT (0),
    SoLuong INT NULL,
    SoLuongDaDung INT NOT NULL CONSTRAINT DF_KhuyenMai_SoLuongDaDung DEFAULT (0),
    MoiNguoiToiDa INT NOT NULL CONSTRAINT DF_KhuyenMai_MoiNguoiToiDa DEFAULT (1),
    HieuLucTu DATETIME2(0) NOT NULL,
    HieuLucDen DATETIME2(0) NOT NULL,
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_KhuyenMai_TrangThai DEFAULT ('ACTIVE'),
    MaNguoiTaoLoai VARCHAR(10) NOT NULL,
    MaNguoiTao INT NOT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_KhuyenMai_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_KhuyenMai_PhamVi CHECK (PhamVi IN ('SAN', 'CUA_HANG')),
    CONSTRAINT CK_KhuyenMai_PhamViCuaHang CHECK ((PhamVi = 'CUA_HANG' AND MaCuaHang IS NOT NULL) OR (PhamVi = 'SAN' AND MaCuaHang IS NULL)),
    CONSTRAINT CK_KhuyenMai_LoaiGiam CHECK (LoaiGiam IN ('PHAN_TRAM', 'SO_TIEN')),
    CONSTRAINT CK_KhuyenMai_GiaTri CHECK (GiaTri > 0 AND (LoaiGiam = 'SO_TIEN' OR GiaTri <= 100)),
    CONSTRAINT CK_KhuyenMai_TrangThai CHECK (TrangThai IN ('ACTIVE', 'INACTIVE')),
    CONSTRAINT CK_KhuyenMai_NguoiTaoLoai CHECK (MaNguoiTaoLoai IN ('ADMIN', 'SELLER')),
    CONSTRAINT CK_KhuyenMai_HieuLuc CHECK (HieuLucDen > HieuLucTu)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_KhuyenMai_Ma' AND object_id = OBJECT_ID('dbo.KhuyenMai'))
CREATE UNIQUE INDEX IX_KhuyenMai_Ma ON dbo.KhuyenMai(Ma);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_KhuyenMai_CuaHang' AND object_id = OBJECT_ID('dbo.KhuyenMai'))
CREATE INDEX IX_KhuyenMai_CuaHang ON dbo.KhuyenMai(MaCuaHang) WHERE MaCuaHang IS NOT NULL;
GO

IF OBJECT_ID('dbo.SuDungKhuyenMai', 'U') IS NULL
CREATE TABLE dbo.SuDungKhuyenMai (
    MaSuDung BIGINT IDENTITY(1,1) CONSTRAINT PK_SuDungKhuyenMai PRIMARY KEY,
    MaKhuyenMai INT NOT NULL CONSTRAINT FK_SuDung_KhuyenMai REFERENCES dbo.KhuyenMai(MaKhuyenMai),
    MaNguoiMua INT NOT NULL CONSTRAINT FK_SuDung_NguoiMua REFERENCES dbo.NguoiMua(MaNguoiMua),
    MaDonHang INT NOT NULL CONSTRAINT FK_SuDung_DonHang REFERENCES dbo.DonHang(MaDonHang),
    -- Một khuyến mãi cấp sàn (PhamVi=SAN) áp dụng cho nhiều đơn (nhiều cửa
    -- hàng) trong cùng 1 lượt đặt hàng tạo ra nhiều dòng SuDungKhuyenMai —
    -- MaNhomDonHang cho biết các dòng đó cùng một lượt dùng, để đếm
    -- MoiNguoiToiDa đúng là "1 lượt", không phải "1 dòng".
    MaNhomDonHang UNIQUEIDENTIFIER NULL,
    SoTienGiam DECIMAL(18,2) NOT NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_SuDung_ThoiGian DEFAULT (SYSUTCDATETIME())
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SuDungKhuyenMai_MaDonHang' AND object_id = OBJECT_ID('dbo.SuDungKhuyenMai'))
CREATE UNIQUE INDEX IX_SuDungKhuyenMai_MaDonHang ON dbo.SuDungKhuyenMai(MaDonHang);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SuDungKhuyenMai_Nguoi' AND object_id = OBJECT_ID('dbo.SuDungKhuyenMai'))
CREATE INDEX IX_SuDungKhuyenMai_Nguoi ON dbo.SuDungKhuyenMai(MaKhuyenMai, MaNguoiMua);
GO

-- NhomDonHang's existing CK_NhomDonHang_Tien required TongThanhToan =
-- TongTienHang + TongPhiVanChuyen exactly, with no room for a discount.
-- Add TongGiamGia and widen the invariant to account for it.
IF COL_LENGTH('dbo.NhomDonHang', 'TongGiamGia') IS NULL
    ALTER TABLE dbo.NhomDonHang ADD TongGiamGia DECIMAL(18,2) NOT NULL CONSTRAINT DF_NhomDonHang_TongGiamGia DEFAULT (0);
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_NhomDonHang_Tien')
    ALTER TABLE dbo.NhomDonHang DROP CONSTRAINT CK_NhomDonHang_Tien;
GO
ALTER TABLE dbo.NhomDonHang ADD CONSTRAINT CK_NhomDonHang_Tien CHECK (
    TongTienHang >= 0 AND TongPhiVanChuyen >= 0 AND TongGiamGia >= 0
    AND TongThanhToan = TongTienHang + TongPhiVanChuyen - TongGiamGia
);
GO
