/*
  StillGood - Database schema V2
  SQL Server / Azure SQL

  Quy uoc:
  - Ma trang thai duoc luu bang VARCHAR khong dau; UI tu dich sang tieng Viet.
  - Thoi gian nghiep vu dung DATETIME2(0), mac dinh UTC.
  - Tien te dung DECIMAL(18,2), phan tram dung DECIMAL(5,2).
  - Script khong tao/xoa database va khong xoa du lieu.
  - Hay ket noi truc tiep vao MOT DATABASE RONG truoc khi chay.
  - Toan bo schema nam trong mot transaction: loi bat ky se ROLLBACK.
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID(N'dbo.NhanVien', N'U') IS NOT NULL
       OR OBJECT_ID(N'dbo.NguoiMua', N'U') IS NOT NULL
       OR OBJECT_ID(N'dbo.SanPham', N'U') IS NOT NULL
    BEGIN
        THROW 51000, 'Database is not empty. Do not run the V2 initialization script here. Use a reviewed migration script instead.', 1;
    END;

/* =========================
   1. TAI KHOAN VA PHAN QUYEN
   ========================= */

CREATE TABLE dbo.QuyenHeThong (
    MaQuyenHeThong INT IDENTITY(1,1) CONSTRAINT PK_QuyenHeThong PRIMARY KEY,
    MaQuyen VARCHAR(30) NOT NULL,
    TenQuyen NVARCHAR(100) NOT NULL,
    MoTa NVARCHAR(500) NULL,
    CONSTRAINT UQ_QuyenHeThong_MaQuyen UNIQUE (MaQuyen)
);

CREATE TABLE dbo.NhanVien (
    MaNhanVien INT IDENTITY(1,1) CONSTRAINT PK_NhanVien PRIMARY KEY,
    MaQuyenHeThong INT NOT NULL,
    Email VARCHAR(100) NOT NULL,
    HoVaTen NVARCHAR(100) NOT NULL,
    SDT VARCHAR(15) NULL,
    TaiKhoan VARCHAR(50) NOT NULL,
    MatKhauHash VARCHAR(255) NOT NULL,
    CCCD VARCHAR(20) NULL,
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_NhanVien_TrangThai DEFAULT ('ACTIVE'),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_NhanVien_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_NhanVien_QuyenHeThong FOREIGN KEY (MaQuyenHeThong) REFERENCES dbo.QuyenHeThong(MaQuyenHeThong),
    CONSTRAINT UQ_NhanVien_Email UNIQUE (Email),
    CONSTRAINT UQ_NhanVien_TaiKhoan UNIQUE (TaiKhoan),
    CONSTRAINT CK_NhanVien_TrangThai CHECK (TrangThai IN ('ACTIVE','LOCKED','DISABLED'))
);

CREATE UNIQUE INDEX UX_NhanVien_SDT ON dbo.NhanVien(SDT) WHERE SDT IS NOT NULL;
CREATE UNIQUE INDEX UX_NhanVien_CCCD ON dbo.NhanVien(CCCD) WHERE CCCD IS NOT NULL;

CREATE TABLE dbo.NguoiMua (
    MaNguoiMua INT IDENTITY(1,1) CONSTRAINT PK_NguoiMua PRIMARY KEY,
    HoVaTen NVARCHAR(100) NOT NULL,
    SDT VARCHAR(15) NULL,
    TaiKhoan VARCHAR(50) NOT NULL,
    MatKhauHash VARCHAR(255) NOT NULL,
    Email VARCHAR(100) NULL,
    AnhDaiDien NVARCHAR(500) NULL,
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_NguoiMua_TrangThai DEFAULT ('ACTIVE'),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_NguoiMua_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT UQ_NguoiMua_TaiKhoan UNIQUE (TaiKhoan),
    CONSTRAINT CK_NguoiMua_TrangThai CHECK (TrangThai IN ('ACTIVE','LOCKED','DISABLED'))
);

CREATE UNIQUE INDEX UX_NguoiMua_Email ON dbo.NguoiMua(Email) WHERE Email IS NOT NULL;
CREATE UNIQUE INDEX UX_NguoiMua_SDT ON dbo.NguoiMua(SDT) WHERE SDT IS NOT NULL;

CREATE TABLE dbo.NguoiBan (
    MaNguoiBan INT IDENTITY(1,1) CONSTRAINT PK_NguoiBan PRIMARY KEY,
    Email VARCHAR(100) NOT NULL,
    HoVaTen NVARCHAR(100) NOT NULL,
    SDT VARCHAR(15) NOT NULL,
    TaiKhoan VARCHAR(50) NOT NULL,
    MatKhauHash VARCHAR(255) NOT NULL,
    CCCD VARCHAR(20) NOT NULL,
    AnhCCCDMatTruoc NVARCHAR(500) NULL,
    AnhCCCDMatSau NVARCHAR(500) NULL,
    TrangThaiTaiKhoan VARCHAR(30) NOT NULL CONSTRAINT DF_NguoiBan_TrangThaiTaiKhoan DEFAULT ('ACTIVE'),
    TrangThaiXetDuyet VARCHAR(30) NOT NULL CONSTRAINT DF_NguoiBan_TrangThaiXetDuyet DEFAULT ('PENDING'),
    MaNhanVienXetDuyet INT NULL,
    NgayGuiXetDuyet DATETIME2(0) NOT NULL CONSTRAINT DF_NguoiBan_NgayGui DEFAULT (SYSUTCDATETIME()),
    NgayXetDuyet DATETIME2(0) NULL,
    LyDoTuChoi NVARCHAR(500) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_NguoiBan_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_NguoiBan_NhanVien FOREIGN KEY (MaNhanVienXetDuyet) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT UQ_NguoiBan_Email UNIQUE (Email),
    CONSTRAINT UQ_NguoiBan_SDT UNIQUE (SDT),
    CONSTRAINT UQ_NguoiBan_TaiKhoan UNIQUE (TaiKhoan),
    CONSTRAINT UQ_NguoiBan_CCCD UNIQUE (CCCD),
    CONSTRAINT CK_NguoiBan_TaiKhoan CHECK (TrangThaiTaiKhoan IN ('ACTIVE','LOCKED','DISABLED')),
    CONSTRAINT CK_NguoiBan_XetDuyet CHECK (TrangThaiXetDuyet IN ('PENDING','APPROVED','REJECTED','REQUIRES_UPDATE'))
);

/* =========================
   2. CUA HANG VA SAN PHAM
   ========================= */

CREATE TABLE dbo.CuaHang (
    MaCuaHang INT IDENTITY(1,1) CONSTRAINT PK_CuaHang PRIMARY KEY,
    MaNguoiBan INT NOT NULL,
    TenCuaHang NVARCHAR(150) NOT NULL,
    MoTa NVARCHAR(2000) NULL,
    HinhAnh NVARCHAR(500) NULL,
    DiaChi NVARCHAR(255) NOT NULL,
    KinhDo DECIMAL(10,7) NULL,
    ViDo DECIMAL(10,7) NULL,
    MaSoThue VARCHAR(30) NOT NULL,
    HinhAnhGiayPhep NVARCHAR(500) NULL,
    TrangThaiHoatDong VARCHAR(30) NOT NULL CONSTRAINT DF_CuaHang_HoatDong DEFAULT ('INACTIVE'),
    TrangThaiXetDuyet VARCHAR(30) NOT NULL CONSTRAINT DF_CuaHang_XetDuyet DEFAULT ('PENDING'),
    MaNhanVienXetDuyet INT NULL,
    NgayDangKy DATETIME2(0) NOT NULL CONSTRAINT DF_CuaHang_NgayDangKy DEFAULT (SYSUTCDATETIME()),
    NgayXetDuyet DATETIME2(0) NULL,
    LyDoTuChoi NVARCHAR(500) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_CuaHang_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_CuaHang_NguoiBan FOREIGN KEY (MaNguoiBan) REFERENCES dbo.NguoiBan(MaNguoiBan),
    CONSTRAINT FK_CuaHang_NhanVien FOREIGN KEY (MaNhanVienXetDuyet) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT UQ_CuaHang_MaSoThue UNIQUE (MaSoThue),
    CONSTRAINT CK_CuaHang_HoatDong CHECK (TrangThaiHoatDong IN ('ACTIVE','INACTIVE','SUSPENDED','CLOSED')),
    CONSTRAINT CK_CuaHang_XetDuyet CHECK (TrangThaiXetDuyet IN ('PENDING','APPROVED','REJECTED','REQUIRES_UPDATE')),
    CONSTRAINT CK_CuaHang_KinhDo CHECK (KinhDo IS NULL OR KinhDo BETWEEN -180 AND 180),
    CONSTRAINT CK_CuaHang_ViDo CHECK (ViDo IS NULL OR ViDo BETWEEN -90 AND 90)
);

CREATE INDEX IX_CuaHang_MaNguoiBan ON dbo.CuaHang(MaNguoiBan);
CREATE INDEX IX_CuaHang_ViTri ON dbo.CuaHang(ViDo, KinhDo);

CREATE TABLE dbo.DanhMuc (
    MaDanhMuc INT IDENTITY(1,1) CONSTRAINT PK_DanhMuc PRIMARY KEY,
    MaCuaHang INT NULL,
    TenDanhMuc NVARCHAR(100) NOT NULL,
    MoTa NVARCHAR(500) NULL,
    TrangThai BIT NOT NULL CONSTRAINT DF_DanhMuc_TrangThai DEFAULT (1),
    CONSTRAINT UQ_DanhMuc_Ten UNIQUE (TenDanhMuc, MaCuaHang),
    CONSTRAINT FK_DanhMuc_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang)
);
-- MaCuaHang NULL = danh mục dùng chung toàn sàn (do Admin quản lý).
-- MaCuaHang có giá trị = danh mục riêng do cửa hàng đó tự tạo, chỉ dùng cho sản phẩm của cửa hàng này.

CREATE TABLE dbo.SanPham (
    MaSanPham INT IDENTITY(1,1) CONSTRAINT PK_SanPham PRIMARY KEY,
    MaDanhMuc INT NOT NULL,
    MaCuaHang INT NOT NULL,
    MaSKU VARCHAR(80) NULL,
    TenSanPham NVARCHAR(200) NOT NULL,
    ThuongHieu NVARCHAR(100) NULL,
    DonViTinh NVARCHAR(50) NOT NULL,
    MoTa NVARCHAR(4000) NULL,
    HinhAnh NVARCHAR(500) NULL,
    GiaGoc DECIMAL(18,2) NOT NULL,
    DiemDanhGiaTrungBinh DECIMAL(3,2) NOT NULL CONSTRAINT DF_SanPham_Diem DEFAULT (0),
    SoLuotDanhGia INT NOT NULL CONSTRAINT DF_SanPham_SoLuot DEFAULT (0),
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_SanPham_TrangThai DEFAULT ('DRAFT'),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_SanPham_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_SanPham_DanhMuc FOREIGN KEY (MaDanhMuc) REFERENCES dbo.DanhMuc(MaDanhMuc),
    CONSTRAINT FK_SanPham_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT CK_SanPham_GiaGoc CHECK (GiaGoc >= 0),
    CONSTRAINT CK_SanPham_Diem CHECK (DiemDanhGiaTrungBinh BETWEEN 0 AND 5),
    CONSTRAINT CK_SanPham_TrangThai CHECK (TrangThai IN ('DRAFT','ACTIVE','INACTIVE','REJECTED','DELETED'))
);

CREATE UNIQUE INDEX UX_SanPham_CuaHang_SKU ON dbo.SanPham(MaCuaHang, MaSKU) WHERE MaSKU IS NOT NULL;
CREATE INDEX IX_SanPham_DanhMuc_TrangThai ON dbo.SanPham(MaDanhMuc, TrangThai);
CREATE INDEX IX_SanPham_CuaHang_TrangThai ON dbo.SanPham(MaCuaHang, TrangThai);

CREATE TABLE dbo.LoSanPham (
    MaLo INT IDENTITY(1,1) CONSTRAINT PK_LoSanPham PRIMARY KEY,
    MaSanPham INT NOT NULL,
    MaLoCuaNguoiBan VARCHAR(100) NOT NULL,
    DonViTinh NVARCHAR(50) NOT NULL,
    NgayNhap DATE NOT NULL,
    NgaySanXuat DATE NULL,
    HanSuDung DATETIME2(0) NOT NULL,
    SoLuongNhap INT NOT NULL,
    SoLuongTon INT NOT NULL,
    SoLuongDaGiu INT NOT NULL CONSTRAINT DF_LoSanPham_DaGiu DEFAULT (0),
    PhanTramGiamToiThieu DECIMAL(5,2) NOT NULL CONSTRAINT DF_LoSanPham_GiamMin DEFAULT (0),
    PhanTramGiamToiDa DECIMAL(5,2) NOT NULL CONSTRAINT DF_LoSanPham_GiamMax DEFAULT (0),
    PhanTramGiamThuCong DECIMAL(5,2) NULL,
    GiaBanThuCong DECIMAL(18,2) NULL,
    TuDongDieuChinhGia BIT NOT NULL CONSTRAINT DF_LoSanPham_TuDongGia DEFAULT (1),
    LaGiaiCuuTrongNgay BIT NOT NULL CONSTRAINT DF_LoSanPham_GiaiCuu DEFAULT (0),
    ThoiGianGiaiCuuKetThuc DATETIME2(0) NULL,
    HinhAnh NVARCHAR(500) NULL,
    MucDoCanHan VARCHAR(30) NOT NULL CONSTRAINT DF_LoSanPham_MucDo DEFAULT ('NORMAL'),
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_LoSanPham_TrangThai DEFAULT ('ACTIVE'),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_LoSanPham_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_LoSanPham_SanPham FOREIGN KEY (MaSanPham) REFERENCES dbo.SanPham(MaSanPham),
    CONSTRAINT UQ_LoSanPham_MaLo UNIQUE (MaSanPham, MaLoCuaNguoiBan),
    CONSTRAINT CK_LoSanPham_Ngay CHECK (NgaySanXuat IS NULL OR NgaySanXuat <= CAST(HanSuDung AS DATE)),
    CONSTRAINT CK_LoSanPham_SoLuong CHECK (SoLuongNhap >= 0 AND SoLuongTon >= 0 AND SoLuongDaGiu >= 0 AND SoLuongTon + SoLuongDaGiu <= SoLuongNhap),
    CONSTRAINT CK_LoSanPham_Giam CHECK (PhanTramGiamToiThieu BETWEEN 0 AND 100 AND PhanTramGiamToiDa BETWEEN 0 AND 100 AND PhanTramGiamToiThieu <= PhanTramGiamToiDa),
    CONSTRAINT CK_LoSanPham_GiamThuCong CHECK (PhanTramGiamThuCong IS NULL OR PhanTramGiamThuCong BETWEEN 0 AND 100),
    CONSTRAINT CK_LoSanPham_GiaThuCong CHECK (GiaBanThuCong IS NULL OR GiaBanThuCong >= 0),
    CONSTRAINT CK_LoSanPham_MucDo CHECK (MucDoCanHan IN ('NORMAL','LIGHT','MEDIUM','URGENT','SAME_DAY','EXPIRED')),
    CONSTRAINT CK_LoSanPham_TrangThai CHECK (TrangThai IN ('DRAFT','ACTIVE','PAUSED','SOLD_OUT','EXPIRED','DISPOSED','RETURNED')),
    CONSTRAINT CK_LoSanPham_GiaiCuu CHECK (LaGiaiCuuTrongNgay = 0 OR ThoiGianGiaiCuuKetThuc IS NOT NULL)
);

CREATE INDEX IX_LoSanPham_HanSuDung_TrangThai ON dbo.LoSanPham(TrangThai, HanSuDung);
CREATE INDEX IX_LoSanPham_MaSanPham_TrangThai ON dbo.LoSanPham(MaSanPham, TrangThai);

CREATE TABLE dbo.LichSuGia (
    MaLichSuGia BIGINT IDENTITY(1,1) CONSTRAINT PK_LichSuGia PRIMARY KEY,
    MaLo INT NOT NULL,
    GiaGoc DECIMAL(18,2) NOT NULL,
    DonGiaSauGiam DECIMAL(18,2) NOT NULL,
    PhanTramGiam DECIMAL(5,2) NOT NULL,
    LoaiThayDoi VARCHAR(30) NOT NULL,
    NguoiThucHienLoai VARCHAR(20) NOT NULL CONSTRAINT DF_LichSuGia_NguoiLoai DEFAULT ('SYSTEM'),
    NguoiThucHienId INT NULL,
    LyDo NVARCHAR(500) NULL,
    ThoiDiemBatDau DATETIME2(0) NOT NULL,
    ThoiDiemKetThuc DATETIME2(0) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_LichSuGia_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_LichSuGia_Lo FOREIGN KEY (MaLo) REFERENCES dbo.LoSanPham(MaLo),
    CONSTRAINT CK_LichSuGia_Gia CHECK (GiaGoc >= 0 AND DonGiaSauGiam >= 0 AND PhanTramGiam BETWEEN 0 AND 100),
    CONSTRAINT CK_LichSuGia_Loai CHECK (LoaiThayDoi IN ('AUTO','MANUAL_PERCENT','MANUAL_PRICE','RESTORE_AUTO')),
    CONSTRAINT CK_LichSuGia_Nguoi CHECK (NguoiThucHienLoai IN ('SYSTEM','SELLER','STAFF')),
    CONSTRAINT CK_LichSuGia_ThoiGian CHECK (ThoiDiemKetThuc IS NULL OR ThoiDiemKetThuc > ThoiDiemBatDau)
);

CREATE INDEX IX_LichSuGia_Lo_ThoiGian ON dbo.LichSuGia(MaLo, ThoiDiemBatDau DESC);

/* =========================
   3. DIA CHI VA GIO HANG
   ========================= */

CREATE TABLE dbo.DiaChiNguoiMua (
    MaDiaChi INT IDENTITY(1,1) CONSTRAINT PK_DiaChiNguoiMua PRIMARY KEY,
    MaNguoiMua INT NOT NULL,
    DiaChi NVARCHAR(500) NOT NULL,
    KinhDo DECIMAL(10,7) NULL,
    ViDo DECIMAL(10,7) NULL,
    TenNguoiNhan NVARCHAR(100) NOT NULL,
    SDT VARCHAR(15) NOT NULL,
    MacDinh BIT NOT NULL CONSTRAINT DF_DiaChi_MacDinh DEFAULT (0),
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_DiaChi_TrangThai DEFAULT ('ACTIVE'),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DiaChi_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    CONSTRAINT FK_DiaChi_NguoiMua FOREIGN KEY (MaNguoiMua) REFERENCES dbo.NguoiMua(MaNguoiMua),
    CONSTRAINT CK_DiaChi_TrangThai CHECK (TrangThai IN ('ACTIVE','DELETED')),
    CONSTRAINT CK_DiaChi_KinhDo CHECK (KinhDo IS NULL OR KinhDo BETWEEN -180 AND 180),
    CONSTRAINT CK_DiaChi_ViDo CHECK (ViDo IS NULL OR ViDo BETWEEN -90 AND 90)
);

CREATE UNIQUE INDEX UX_DiaChi_Id_NguoiMua ON dbo.DiaChiNguoiMua(MaDiaChi, MaNguoiMua);
CREATE UNIQUE INDEX UX_DiaChi_MacDinh ON dbo.DiaChiNguoiMua(MaNguoiMua) WHERE MacDinh = 1 AND TrangThai = 'ACTIVE';
CREATE INDEX IX_DiaChi_NguoiMua ON dbo.DiaChiNguoiMua(MaNguoiMua, TrangThai);

CREATE TABLE dbo.GioHang (
    MaGioHang INT IDENTITY(1,1) CONSTRAINT PK_GioHang PRIMARY KEY,
    MaNguoiMua INT NOT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_GioHang_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_GioHang_NguoiMua FOREIGN KEY (MaNguoiMua) REFERENCES dbo.NguoiMua(MaNguoiMua),
    CONSTRAINT UQ_GioHang_NguoiMua UNIQUE (MaNguoiMua)
);

CREATE TABLE dbo.ChiTietGioHang (
    MaChiTietGioHang INT IDENTITY(1,1) CONSTRAINT PK_ChiTietGioHang PRIMARY KEY,
    MaGioHang INT NOT NULL,
    MaLo INT NOT NULL,
    SoLuong INT NOT NULL CONSTRAINT DF_CTGH_SoLuong DEFAULT (1),
    DonGiaTaiThoiDiemThem DECIMAL(18,2) NOT NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_CTGH_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_CTGH_GioHang FOREIGN KEY (MaGioHang) REFERENCES dbo.GioHang(MaGioHang) ON DELETE CASCADE,
    CONSTRAINT FK_CTGH_Lo FOREIGN KEY (MaLo) REFERENCES dbo.LoSanPham(MaLo),
    CONSTRAINT UQ_CTGH_GioHang_Lo UNIQUE (MaGioHang, MaLo),
    CONSTRAINT CK_CTGH_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT CK_CTGH_DonGia CHECK (DonGiaTaiThoiDiemThem >= 0)
);

CREATE INDEX IX_CTGH_MaLo ON dbo.ChiTietGioHang(MaLo);

/* =========================
   4. DON HANG VA VAN CHUYEN
   ========================= */

CREATE TABLE dbo.NhomDonHang (
    MaNhomDonHang UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_NhomDonHang PRIMARY KEY CONSTRAINT DF_NhomDonHang_Id DEFAULT (NEWSEQUENTIALID()),
    MaNguoiMua INT NOT NULL,
    TongTienHang DECIMAL(18,2) NOT NULL,
    TongPhiVanChuyen DECIMAL(18,2) NOT NULL CONSTRAINT DF_NhomDonHang_Phi DEFAULT (0),
    TongThanhToan DECIMAL(18,2) NOT NULL,
    TrangThaiThanhToan VARCHAR(30) NOT NULL CONSTRAINT DF_NhomDonHang_ThanhToan DEFAULT ('UNPAID'),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_NhomDonHang_CreatedAt DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_NhomDonHang_NguoiMua FOREIGN KEY (MaNguoiMua) REFERENCES dbo.NguoiMua(MaNguoiMua),
    CONSTRAINT UQ_NhomDonHang_Id_NguoiMua UNIQUE (MaNhomDonHang, MaNguoiMua),
    CONSTRAINT CK_NhomDonHang_Tien CHECK (TongTienHang >= 0 AND TongPhiVanChuyen >= 0 AND TongThanhToan = TongTienHang + TongPhiVanChuyen),
    CONSTRAINT CK_NhomDonHang_ThanhToan CHECK (TrangThaiThanhToan IN ('UNPAID','PENDING','PAID','FAILED','PARTIALLY_REFUNDED','REFUNDED'))
);

CREATE TABLE dbo.DonHang (
    MaDonHang INT IDENTITY(1,1) CONSTRAINT PK_DonHang PRIMARY KEY,
    MaNhomDonHang UNIQUEIDENTIFIER NOT NULL,
    MaNguoiMua INT NOT NULL,
    MaCuaHang INT NOT NULL,
    MaDiaChiNguon INT NULL,
    LoaiNhanHang VARCHAR(30) NOT NULL,
    TenNguoiNhan NVARCHAR(100) NOT NULL,
    SDTNguoiNhan VARCHAR(15) NOT NULL,
    DiaChiNhan NVARCHAR(500) NULL,
    KinhDoNhan DECIMAL(10,7) NULL,
    ViDoNhan DECIMAL(10,7) NULL,
    TienHang DECIMAL(18,2) NOT NULL,
    PhiVanChuyen DECIMAL(18,2) NOT NULL CONSTRAINT DF_DonHang_Phi DEFAULT (0),
    GiamGia DECIMAL(18,2) NOT NULL CONSTRAINT DF_DonHang_Giam DEFAULT (0),
    TongTien DECIMAL(18,2) NOT NULL,
    TrangThaiDonHang VARCHAR(30) NOT NULL CONSTRAINT DF_DonHang_TrangThai DEFAULT ('PENDING_PAYMENT'),
    TrangThaiThanhToan VARCHAR(30) NOT NULL CONSTRAINT DF_DonHang_ThanhToan DEFAULT ('UNPAID'),
    NgayDatHang DATETIME2(0) NOT NULL CONSTRAINT DF_DonHang_NgayDat DEFAULT (SYSUTCDATETIME()),
    GhiChu NVARCHAR(500) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_DonHang_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_DonHang_Nhom_NguoiMua FOREIGN KEY (MaNhomDonHang, MaNguoiMua) REFERENCES dbo.NhomDonHang(MaNhomDonHang, MaNguoiMua),
    CONSTRAINT FK_DonHang_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang),
    CONSTRAINT FK_DonHang_DiaChi_NguoiMua FOREIGN KEY (MaDiaChiNguon, MaNguoiMua) REFERENCES dbo.DiaChiNguoiMua(MaDiaChi, MaNguoiMua),
    CONSTRAINT CK_DonHang_LoaiNhan CHECK (LoaiNhanHang IN ('DELIVERY','STORE_PICKUP')),
    CONSTRAINT CK_DonHang_Tien CHECK (TienHang >= 0 AND PhiVanChuyen >= 0 AND GiamGia >= 0 AND GiamGia <= TienHang + PhiVanChuyen AND TongTien = TienHang + PhiVanChuyen - GiamGia),
    CONSTRAINT CK_DonHang_TrangThai CHECK (TrangThaiDonHang IN ('PENDING_PAYMENT','PENDING_CONFIRMATION','CONFIRMED','PREPARING','READY_FOR_PICKUP','READY_FOR_DELIVERY','SHIPPING','COMPLETED','CANCELLED','RETURN_PENDING','RETURNED','REFUNDED')),
    CONSTRAINT CK_DonHang_ThanhToan CHECK (TrangThaiThanhToan IN ('UNPAID','PENDING','PAID','FAILED','PARTIALLY_REFUNDED','REFUNDED')),
    CONSTRAINT CK_DonHang_DiaChiGiao CHECK (LoaiNhanHang <> 'DELIVERY' OR DiaChiNhan IS NOT NULL)
);

CREATE INDEX IX_DonHang_NguoiMua_NgayDat ON dbo.DonHang(MaNguoiMua, NgayDatHang DESC);
CREATE INDEX IX_DonHang_CuaHang_TrangThai ON dbo.DonHang(MaCuaHang, TrangThaiDonHang, NgayDatHang DESC);
CREATE INDEX IX_DonHang_Nhom ON dbo.DonHang(MaNhomDonHang);

CREATE TABLE dbo.ChiTietDonHang (
    MaChiTietDonHang INT IDENTITY(1,1) CONSTRAINT PK_ChiTietDonHang PRIMARY KEY,
    MaDonHang INT NOT NULL,
    MaLo INT NOT NULL,
    TenSanPhamSnapshot NVARCHAR(200) NOT NULL,
    HinhAnhSnapshot NVARCHAR(500) NULL,
    DonGiaGoc DECIMAL(18,2) NOT NULL,
    PhanTramGiam DECIMAL(5,2) NOT NULL,
    DonGia DECIMAL(18,2) NOT NULL,
    SoLuong INT NOT NULL,
    ThanhTien AS CONVERT(DECIMAL(18,2), DonGia * SoLuong) PERSISTED,
    CONSTRAINT FK_CTDH_DonHang FOREIGN KEY (MaDonHang) REFERENCES dbo.DonHang(MaDonHang),
    CONSTRAINT FK_CTDH_Lo FOREIGN KEY (MaLo) REFERENCES dbo.LoSanPham(MaLo),
    CONSTRAINT UQ_CTDH_DonHang_Lo UNIQUE (MaDonHang, MaLo),
    CONSTRAINT CK_CTDH_Gia CHECK (DonGiaGoc >= 0 AND DonGia >= 0 AND PhanTramGiam BETWEEN 0 AND 100),
    CONSTRAINT CK_CTDH_SoLuong CHECK (SoLuong > 0)
);

CREATE INDEX IX_CTDH_MaLo ON dbo.ChiTietDonHang(MaLo);

CREATE TABLE dbo.LichSuDonHang (
    MaLichSuDonHang BIGINT IDENTITY(1,1) CONSTRAINT PK_LichSuDonHang PRIMARY KEY,
    MaDonHang INT NOT NULL,
    TrangThaiCu VARCHAR(30) NULL,
    TrangThaiMoi VARCHAR(30) NOT NULL,
    NguoiThucHienLoai VARCHAR(20) NOT NULL,
    NguoiThucHienId INT NULL,
    GhiChu NVARCHAR(500) NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_LSDH_ThoiGian DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_LSDH_DonHang FOREIGN KEY (MaDonHang) REFERENCES dbo.DonHang(MaDonHang),
    CONSTRAINT CK_LSDH_Nguoi CHECK (NguoiThucHienLoai IN ('SYSTEM','BUYER','SELLER','STAFF','CARRIER'))
);

CREATE INDEX IX_LSDH_DonHang_ThoiGian ON dbo.LichSuDonHang(MaDonHang, ThoiGian DESC);

CREATE TABLE dbo.DonViVanChuyen (
    MaDVVC INT IDENTITY(1,1) CONSTRAINT PK_DonViVanChuyen PRIMARY KEY,
    MaDonVi VARCHAR(30) NOT NULL,
    TenDVVC NVARCHAR(100) NOT NULL,
    LaDonViNoiBo BIT NOT NULL CONSTRAINT DF_DVVC_NoiBo DEFAULT (0),
    TyLeGiaoThanhCong DECIMAL(5,2) NULL,
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_DVVC_TrangThai DEFAULT ('ACTIVE'),
    CONSTRAINT UQ_DVVC_Ma UNIQUE (MaDonVi),
    CONSTRAINT UQ_DVVC_Ten UNIQUE (TenDVVC),
    CONSTRAINT CK_DVVC_TyLe CHECK (TyLeGiaoThanhCong IS NULL OR TyLeGiaoThanhCong BETWEEN 0 AND 100),
    CONSTRAINT CK_DVVC_TrangThai CHECK (TrangThai IN ('ACTIVE','INACTIVE'))
);

CREATE TABLE dbo.DonGiaoTanNoi (
    MaDonHang INT CONSTRAINT PK_DonGiaoTanNoi PRIMARY KEY,
    MaDVVC INT NULL,
    MaVanDon VARCHAR(100) NULL,
    LoaiDichVu VARCHAR(30) NOT NULL,
    TrangThaiVanChuyen VARCHAR(30) NOT NULL CONSTRAINT DF_DGTN_TrangThai DEFAULT ('WAITING_ASSIGNMENT'),
    PhiVanChuyen DECIMAL(18,2) NOT NULL CONSTRAINT DF_DGTN_Phi DEFAULT (0),
    SoTienCOD DECIMAL(18,2) NOT NULL CONSTRAINT DF_DGTN_COD DEFAULT (0),
    TrongLuongGram INT NULL,
    ChieuDaiCm DECIMAL(8,2) NULL,
    ChieuRongCm DECIMAL(8,2) NULL,
    ChieuCaoCm DECIMAL(8,2) NULL,
    ThoiGianLayDuKien DATETIME2(0) NULL,
    ThoiGianLayThucTe DATETIME2(0) NULL,
    ThoiGianGiaoDuKien DATETIME2(0) NULL,
    ThoiGianGiaoThucTe DATETIME2(0) NULL,
    SoLanGiao INT NOT NULL CONSTRAINT DF_DGTN_SoLan DEFAULT (0),
    LyDoGiaoThatBai NVARCHAR(500) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_DGTN_DonHang FOREIGN KEY (MaDonHang) REFERENCES dbo.DonHang(MaDonHang),
    CONSTRAINT FK_DGTN_DVVC FOREIGN KEY (MaDVVC) REFERENCES dbo.DonViVanChuyen(MaDVVC),
    CONSTRAINT CK_DGTN_DichVu CHECK (LoaiDichVu IN ('STANDARD','EXPRESS','BULKY')),
    CONSTRAINT CK_DGTN_TrangThai CHECK (TrangThaiVanChuyen IN ('WAITING_ASSIGNMENT','ASSIGNED','PICKED_UP','IN_TRANSIT','OUT_FOR_DELIVERY','DELIVERED','DELIVERY_FAILED','RETURNING','RETURNED')),
    CONSTRAINT CK_DGTN_Tien CHECK (PhiVanChuyen >= 0 AND SoTienCOD >= 0),
    CONSTRAINT CK_DGTN_KichThuoc CHECK ((TrongLuongGram IS NULL OR TrongLuongGram > 0) AND (ChieuDaiCm IS NULL OR ChieuDaiCm > 0) AND (ChieuRongCm IS NULL OR ChieuRongCm > 0) AND (ChieuCaoCm IS NULL OR ChieuCaoCm > 0))
);

CREATE UNIQUE INDEX UX_DGTN_MaVanDon ON dbo.DonGiaoTanNoi(MaVanDon) WHERE MaVanDon IS NOT NULL;

CREATE TABLE dbo.LichSuVanChuyen (
    MaLichSuVanChuyen BIGINT IDENTITY(1,1) CONSTRAINT PK_LichSuVanChuyen PRIMARY KEY,
    MaDonHang INT NOT NULL,
    TrangThai VARCHAR(30) NOT NULL,
    ViTri NVARCHAR(255) NULL,
    KinhDo DECIMAL(10,7) NULL,
    ViDo DECIMAL(10,7) NULL,
    GhiChu NVARCHAR(500) NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_LSVC_ThoiGian DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_LSVC_DonHang FOREIGN KEY (MaDonHang) REFERENCES dbo.DonGiaoTanNoi(MaDonHang)
);

CREATE INDEX IX_LSVC_DonHang_ThoiGian ON dbo.LichSuVanChuyen(MaDonHang, ThoiGian DESC);

CREATE TABLE dbo.DonTuDenCuaHang (
    MaDonHang INT CONSTRAINT PK_DonTuDenCuaHang PRIMARY KEY,
    MaXacNhan VARCHAR(20) NOT NULL,
    ThoiGianNhanDuKien DATETIME2(0) NOT NULL,
    HanNhan DATETIME2(0) NOT NULL,
    ThoiGianNhanThucTe DATETIME2(0) NULL,
    CONSTRAINT FK_DTDCH_DonHang FOREIGN KEY (MaDonHang) REFERENCES dbo.DonHang(MaDonHang),
    CONSTRAINT UQ_DTDCH_MaXacNhan UNIQUE (MaXacNhan),
    CONSTRAINT CK_DTDCH_HanNhan CHECK (HanNhan >= ThoiGianNhanDuKien)
);

/* =========================
   5. THANH TOAN VA HOAN TIEN
   ========================= */

CREATE TABLE dbo.GiaoDichThanhToan (
    MaGiaoDich BIGINT IDENTITY(1,1) CONSTRAINT PK_GiaoDichThanhToan PRIMARY KEY,
    MaNhomDonHang UNIQUEIDENTIFIER NOT NULL,
    PhuongThuc VARCHAR(30) NOT NULL,
    MaDonHangDoiTac VARCHAR(100) NOT NULL,
    MaYeuCau VARCHAR(100) NOT NULL,
    MaGiaoDichDoiTac VARCHAR(100) NULL,
    SoTien DECIMAL(18,2) NOT NULL,
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_GDTT_TrangThai DEFAULT ('PENDING'),
    PayUrl NVARCHAR(2000) NULL,
    Deeplink NVARCHAR(2000) NULL,
    QrCodeUrl NVARCHAR(2000) NULL,
    MaKetQua INT NULL,
    ThongDiep NVARCHAR(500) NULL,
    ThoiGianTao DATETIME2(0) NOT NULL CONSTRAINT DF_GDTT_Tao DEFAULT (SYSUTCDATETIME()),
    ThoiGianHetHan DATETIME2(0) NULL,
    ThoiGianThanhToan DATETIME2(0) NULL,
    RawResponse NVARCHAR(MAX) NULL,
    RawCallback NVARCHAR(MAX) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_GDTT_NhomDonHang FOREIGN KEY (MaNhomDonHang) REFERENCES dbo.NhomDonHang(MaNhomDonHang),
    CONSTRAINT UQ_GDTT_DoiTac UNIQUE (PhuongThuc, MaDonHangDoiTac),
    CONSTRAINT UQ_GDTT_YeuCau UNIQUE (PhuongThuc, MaYeuCau),
    CONSTRAINT CK_GDTT_PhuongThuc CHECK (PhuongThuc IN ('MOMO','CASH','BANK_TRANSFER')),
    CONSTRAINT CK_GDTT_SoTien CHECK (SoTien >= 0),
    CONSTRAINT CK_GDTT_TrangThai CHECK (TrangThai IN ('PENDING','PAID','FAILED','EXPIRED','CANCELLED','PARTIALLY_REFUNDED','REFUNDED'))
);

CREATE INDEX IX_GDTT_Nhom_TrangThai ON dbo.GiaoDichThanhToan(MaNhomDonHang, TrangThai);

/* =========================
   6. DANH GIA, KHIEU NAI
   ========================= */

CREATE TABLE dbo.DanhGiaSanPham (
    MaDanhGia INT IDENTITY(1,1) CONSTRAINT PK_DanhGiaSanPham PRIMARY KEY,
    MaChiTietDonHang INT NOT NULL,
    MaNguoiMua INT NOT NULL,
    SoSao TINYINT NOT NULL,
    TieuDe NVARCHAR(150) NULL,
    NoiDung NVARCHAR(2000) NULL,
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_DanhGia_TrangThai DEFAULT ('VISIBLE'),
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_DanhGia_ThoiGian DEFAULT (SYSUTCDATETIME()),
    UpdatedAt DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_DanhGia_CTDH FOREIGN KEY (MaChiTietDonHang) REFERENCES dbo.ChiTietDonHang(MaChiTietDonHang),
    CONSTRAINT FK_DanhGia_NguoiMua FOREIGN KEY (MaNguoiMua) REFERENCES dbo.NguoiMua(MaNguoiMua),
    CONSTRAINT UQ_DanhGia_CTDH_NguoiMua UNIQUE (MaChiTietDonHang, MaNguoiMua),
    CONSTRAINT CK_DanhGia_SoSao CHECK (SoSao BETWEEN 1 AND 5),
    CONSTRAINT CK_DanhGia_TrangThai CHECK (TrangThai IN ('VISIBLE','HIDDEN','REMOVED','UNDER_REVIEW'))
);

CREATE TABLE dbo.HinhAnhDanhGia (
    MaHinhAnh INT IDENTITY(1,1) CONSTRAINT PK_HinhAnhDanhGia PRIMARY KEY,
    MaDanhGia INT NOT NULL,
    Url NVARCHAR(500) NOT NULL,
    ThuTu TINYINT NOT NULL CONSTRAINT DF_HinhAnhDanhGia_ThuTu DEFAULT (0),
    CONSTRAINT FK_HinhAnhDanhGia_DanhGia FOREIGN KEY (MaDanhGia) REFERENCES dbo.DanhGiaSanPham(MaDanhGia) ON DELETE CASCADE,
    CONSTRAINT UQ_HinhAnhDanhGia UNIQUE (MaDanhGia, Url)
);

CREATE TABLE dbo.KhieuNai (
    MaKhieuNai INT IDENTITY(1,1) CONSTRAINT PK_KhieuNai PRIMARY KEY,
    MaChiTietDonHang INT NOT NULL,
    MaNguoiMua INT NOT NULL,
    MaNhanVienPhuTrach INT NULL,
    LoaiKhieuNai VARCHAR(30) NOT NULL,
    TieuDe NVARCHAR(150) NOT NULL,
    NoiDung NVARCHAR(2000) NOT NULL,
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_KhieuNai_TrangThai DEFAULT ('SUBMITTED'),
    PhuongAnXuLy VARCHAR(30) NULL,
    LyDoTuChoi NVARCHAR(500) NULL,
    NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_KhieuNai_NgayTao DEFAULT (SYSUTCDATETIME()),
    NgayTiepNhan DATETIME2(0) NULL,
    NgayHoanTat DATETIME2(0) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_KhieuNai_CTDH FOREIGN KEY (MaChiTietDonHang) REFERENCES dbo.ChiTietDonHang(MaChiTietDonHang),
    CONSTRAINT FK_KhieuNai_NguoiMua FOREIGN KEY (MaNguoiMua) REFERENCES dbo.NguoiMua(MaNguoiMua),
    CONSTRAINT FK_KhieuNai_NhanVien FOREIGN KEY (MaNhanVienPhuTrach) REFERENCES dbo.NhanVien(MaNhanVien),
    CONSTRAINT CK_KhieuNai_Loai CHECK (LoaiKhieuNai IN ('DAMAGED','WRONG_ITEM','MISSING_ITEM','EXPIRY_MISMATCH','DELIVERY','OTHER')),
    CONSTRAINT CK_KhieuNai_TrangThai CHECK (TrangThai IN ('SUBMITTED','NEEDS_EVIDENCE','IN_REVIEW','ACCEPTED','REJECTED','RESOLVING','RESOLVED','CLOSED')),
    CONSTRAINT CK_KhieuNai_PhuongAn CHECK (PhuongAnXuLy IS NULL OR PhuongAnXuLy IN ('REPLACE','PARTIAL_REFUND','FULL_REFUND','REJECT'))
);

CREATE INDEX IX_KhieuNai_TrangThai_NhanVien ON dbo.KhieuNai(TrangThai, MaNhanVienPhuTrach);
CREATE INDEX IX_KhieuNai_NguoiMua ON dbo.KhieuNai(MaNguoiMua, NgayTao DESC);

CREATE TABLE dbo.HinhAnhKhieuNai (
    MaHinhAnh INT IDENTITY(1,1) CONSTRAINT PK_HinhAnhKhieuNai PRIMARY KEY,
    MaKhieuNai INT NOT NULL,
    Url NVARCHAR(500) NOT NULL,
    ThuTu TINYINT NOT NULL CONSTRAINT DF_HinhAnhKhieuNai_ThuTu DEFAULT (0),
    CONSTRAINT FK_HinhAnhKhieuNai_KhieuNai FOREIGN KEY (MaKhieuNai) REFERENCES dbo.KhieuNai(MaKhieuNai) ON DELETE CASCADE,
    CONSTRAINT UQ_HinhAnhKhieuNai UNIQUE (MaKhieuNai, Url)
);

CREATE TABLE dbo.LichSuKhieuNai (
    MaLichSu BIGINT IDENTITY(1,1) CONSTRAINT PK_LichSuKhieuNai PRIMARY KEY,
    MaKhieuNai INT NOT NULL,
    TrangThaiCu VARCHAR(30) NULL,
    TrangThaiMoi VARCHAR(30) NOT NULL,
    NguoiThucHienLoai VARCHAR(20) NOT NULL,
    NguoiThucHienId INT NULL,
    GhiChu NVARCHAR(1000) NULL,
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_LSKN_ThoiGian DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_LSKN_KhieuNai FOREIGN KEY (MaKhieuNai) REFERENCES dbo.KhieuNai(MaKhieuNai)
);

CREATE TABLE dbo.HoanTien (
    MaHoanTien BIGINT IDENTITY(1,1) CONSTRAINT PK_HoanTien PRIMARY KEY,
    MaGiaoDich BIGINT NOT NULL,
    MaChiTietDonHang INT NULL,
    MaKhieuNai INT NULL,
    MaYeuCauHoan VARCHAR(100) NOT NULL,
    MaGiaoDichHoanDoiTac VARCHAR(100) NULL,
    LyDo NVARCHAR(500) NOT NULL,
    TrangThai VARCHAR(30) NOT NULL CONSTRAINT DF_HoanTien_TrangThai DEFAULT ('PENDING'),
    SoLuongHoan INT NULL,
    SoTienHoan DECIMAL(18,2) NOT NULL,
    NgayYeuCau DATETIME2(0) NOT NULL CONSTRAINT DF_HoanTien_NgayYeuCau DEFAULT (SYSUTCDATETIME()),
    NgayHoanTien DATETIME2(0) NULL,
    RawResponse NVARCHAR(MAX) NULL,
    RowVersion ROWVERSION,
    CONSTRAINT FK_HoanTien_GiaoDich FOREIGN KEY (MaGiaoDich) REFERENCES dbo.GiaoDichThanhToan(MaGiaoDich),
    CONSTRAINT FK_HoanTien_CTDH FOREIGN KEY (MaChiTietDonHang) REFERENCES dbo.ChiTietDonHang(MaChiTietDonHang),
    CONSTRAINT FK_HoanTien_KhieuNai FOREIGN KEY (MaKhieuNai) REFERENCES dbo.KhieuNai(MaKhieuNai),
    CONSTRAINT UQ_HoanTien_YeuCau UNIQUE (MaYeuCauHoan),
    CONSTRAINT CK_HoanTien_TrangThai CHECK (TrangThai IN ('PENDING','PROCESSING','SUCCEEDED','FAILED','CANCELLED')),
    CONSTRAINT CK_HoanTien_SoLuong CHECK (SoLuongHoan IS NULL OR SoLuongHoan > 0),
    CONSTRAINT CK_HoanTien_SoTien CHECK (SoTienHoan > 0)
);

/* =========================
   7. CANH BAO VA KIEM TOAN KHO
   ========================= */

CREATE TABLE dbo.CanhBaoHanSuDung (
    MaCanhBao BIGINT IDENTITY(1,1) CONSTRAINT PK_CanhBaoHanSuDung PRIMARY KEY,
    MaLo INT NOT NULL,
    LoaiCanhBao VARCHAR(30) NOT NULL,
    SoNgayConLai INT NULL,
    NoiDung NVARCHAR(500) NOT NULL,
    DaDoc BIT NOT NULL CONSTRAINT DF_CanhBao_DaDoc DEFAULT (0),
    ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_CanhBao_ThoiGian DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT FK_CanhBao_Lo FOREIGN KEY (MaLo) REFERENCES dbo.LoSanPham(MaLo),
    CONSTRAINT CK_CanhBao_Loai CHECK (LoaiCanhBao IN ('LIGHT','MEDIUM','URGENT','SAME_DAY','EXPIRED'))
);

CREATE INDEX IX_CanhBao_Lo_ThoiGian ON dbo.CanhBaoHanSuDung(MaLo, ThoiGian DESC);

CREATE TABLE dbo.XuLyHangHetHan (
    MaXuLy BIGINT IDENTITY(1,1) CONSTRAINT PK_XuLyHangHetHan PRIMARY KEY,
    MaLo INT NOT NULL,
    SoLuong INT NOT NULL,
    HinhThucXuLy VARCHAR(30) NOT NULL CONSTRAINT DF_XuLyHetHan_HinhThuc DEFAULT ('PENDING'),
    NguoiThucHienId INT NULL,
    GhiChu NVARCHAR(500) NULL,
    ThoiGianPhatHien DATETIME2(0) NOT NULL CONSTRAINT DF_XuLyHetHan_PhatHien DEFAULT (SYSUTCDATETIME()),
    ThoiGianXuLy DATETIME2(0) NULL,
    CONSTRAINT FK_XuLyHetHan_Lo FOREIGN KEY (MaLo) REFERENCES dbo.LoSanPham(MaLo),
    CONSTRAINT CK_XuLyHetHan_SoLuong CHECK (SoLuong > 0),
    CONSTRAINT CK_XuLyHetHan_HinhThuc CHECK (HinhThucXuLy IN ('PENDING','DISPOSED','RETURNED_TO_SUPPLIER','DONATED'))
);

CREATE INDEX IX_XuLyHetHan_Lo ON dbo.XuLyHangHetHan(MaLo, ThoiGianPhatHien DESC);

/* Seed quyen co ban */
INSERT INTO dbo.QuyenHeThong (MaQuyen, TenQuyen, MoTa)
VALUES
    ('ADMIN', N'Quản trị viên', N'Quản trị toàn bộ hệ thống'),
    ('STAFF', N'Nhân viên', N'Xét duyệt và xử lý nghiệp vụ');

    COMMIT TRANSACTION;
    PRINT N'Khởi tạo schema QuanLyBanHang V2 thành công.';
END TRY
BEGIN CATCH
    IF XACT_STATE() <> 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
