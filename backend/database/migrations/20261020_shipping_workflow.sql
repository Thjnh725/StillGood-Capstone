/* =====================================================================
   Shipping workflow v2 — shipper identities, delivery attempts, proof of delivery, outbox, new shipment states.
   Additive and idempotent: safe to run more than once, never edits or deletes existing rows.

   Existing shipments keep PhienBanQuyTrinh = 1 (the old behaviour); only shipments created after the API
   is deployed with workflow v2 carry PhienBanQuyTrinh = 2.

   Run:  sqlcmd -S <server> -d <db> -E -C -I -b -i 20261020_shipping_workflow.sql
   (-I = QUOTED_IDENTIFIER, needed for the filtered indexes; -b = stop on the first error)
   ===================================================================== */
SET QUOTED_IDENTIFIER ON;
GO

-- ------------------------------------------------------------ NguoiGiaoHang (shipper identities)
IF OBJECT_ID('dbo.NguoiGiaoHang', 'U') IS NULL
CREATE TABLE dbo.NguoiGiaoHang (
    MaShipper INT IDENTITY(1,1) CONSTRAINT PK_NguoiGiaoHang PRIMARY KEY,
    MaDVVC INT NOT NULL CONSTRAINT FK_NGH_DVVC REFERENCES dbo.DonViVanChuyen(MaDVVC),
    HoTen NVARCHAR(100) NOT NULL,
    SDT VARCHAR(15) NOT NULL,
    TaiKhoan VARCHAR(50) NOT NULL,
    MatKhauHash VARCHAR(100) NOT NULL,
    -- an account can be locked (DISABLED) independently of whether the shipper is working right now
    TrangThaiTaiKhoan VARCHAR(20) NOT NULL CONSTRAINT DF_NGH_TaiKhoan DEFAULT ('ACTIVE'),
    TrangThaiLamViec VARCHAR(20) NOT NULL CONSTRAINT DF_NGH_LamViec DEFAULT ('OFFLINE'),
    LaDieuPhoi BIT NOT NULL CONSTRAINT DF_NGH_DieuPhoi DEFAULT (0),
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_NGH_Created DEFAULT (SYSUTCDATETIME()),
    RowVersion ROWVERSION,
    CONSTRAINT CK_NGH_TaiKhoan CHECK (TrangThaiTaiKhoan IN ('ACTIVE', 'DISABLED')),
    CONSTRAINT CK_NGH_LamViec CHECK (TrangThaiLamViec IN ('AVAILABLE', 'BUSY', 'OFFLINE'))
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_NGH_TaiKhoan' AND object_id = OBJECT_ID('dbo.NguoiGiaoHang'))
    CREATE UNIQUE INDEX UX_NGH_TaiKhoan ON dbo.NguoiGiaoHang(TaiKhoan);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_NGH_DVVC' AND object_id = OBJECT_ID('dbo.NguoiGiaoHang'))
    CREATE INDEX IX_NGH_DVVC ON dbo.NguoiGiaoHang(MaDVVC, TrangThaiLamViec);
GO

-- ------------------------------------------------------------ DonGiaoTanNoi: new columns
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'PhienBanQuyTrinh') IS NULL
    ALTER TABLE dbo.DonGiaoTanNoi ADD PhienBanQuyTrinh TINYINT NOT NULL CONSTRAINT DF_DGTN_PhienBan DEFAULT (1);
GO
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'MaShipper') IS NULL
    ALTER TABLE dbo.DonGiaoTanNoi ADD MaShipper INT NULL CONSTRAINT FK_DGTN_Shipper REFERENCES dbo.NguoiGiaoHang(MaShipper);
GO
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianSanSang') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianSanSang DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianGanShipper') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianGanShipper DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianBatDauGiao') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianBatDauGiao DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianHenGiaoLai') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianHenGiaoLai DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianBatDauHoan') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianBatDauHoan DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianHoanVe') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianHoanVe DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianXacNhanNhanHoan') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianXacNhanNhanHoan DATETIME2(0) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'DaThuCOD') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD DaThuCOD BIT NOT NULL CONSTRAINT DF_DGTN_DaThuCOD DEFAULT (0);
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'SoTienDaThu') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD SoTienDaThu DECIMAL(18,2) NULL;
IF COL_LENGTH('dbo.DonGiaoTanNoi', 'ThoiGianThuCOD') IS NULL ALTER TABLE dbo.DonGiaoTanNoi ADD ThoiGianThuCOD DATETIME2(0) NULL;
GO

-- Replace the status CHECK with the wider set. Old values stay valid, so existing rows are untouched.
BEGIN TRY
    BEGIN TRANSACTION;
    IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_TrangThai' AND parent_object_id = OBJECT_ID('dbo.DonGiaoTanNoi'))
        ALTER TABLE dbo.DonGiaoTanNoi DROP CONSTRAINT CK_DGTN_TrangThai;
    ALTER TABLE dbo.DonGiaoTanNoi ADD CONSTRAINT CK_DGTN_TrangThai CHECK (TrangThaiVanChuyen IN (
        'WAITING_ASSIGNMENT', 'READY_FOR_PICKUP', 'ASSIGNED', 'PICKED_UP', 'IN_TRANSIT', 'OUT_FOR_DELIVERY',
        'DELIVERED', 'DELIVERY_FAILED', 'RESCHEDULED', 'RETURNING', 'RETURNED', 'CANCELLED'));
    COMMIT TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_COD')
    ALTER TABLE dbo.DonGiaoTanNoi ADD CONSTRAINT CK_DGTN_COD CHECK (DaThuCOD = 0 OR (SoTienCOD > 0 AND SoTienDaThu = SoTienCOD));
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_PhienBan')
    ALTER TABLE dbo.DonGiaoTanNoi ADD CONSTRAINT CK_DGTN_PhienBan CHECK (PhienBanQuyTrinh IN (1, 2));
GO
-- A v2 shipment past the pickup queue always has a shipper. (Legacy v1 rows are exempt.)
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DGTN_V2_Shipper')
    ALTER TABLE dbo.DonGiaoTanNoi WITH NOCHECK ADD CONSTRAINT CK_DGTN_V2_Shipper CHECK (
        PhienBanQuyTrinh = 1 OR TrangThaiVanChuyen IN ('WAITING_ASSIGNMENT', 'READY_FOR_PICKUP', 'CANCELLED') OR MaShipper IS NOT NULL);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_DGTN_Pool' AND object_id = OBJECT_ID('dbo.DonGiaoTanNoi'))
    CREATE INDEX IX_DGTN_Pool ON dbo.DonGiaoTanNoi(TrangThaiVanChuyen, MaDVVC) INCLUDE (MaShipper);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_DGTN_Shipper' AND object_id = OBJECT_ID('dbo.DonGiaoTanNoi'))
    CREATE INDEX IX_DGTN_Shipper ON dbo.DonGiaoTanNoi(MaShipper, TrangThaiVanChuyen) WHERE MaShipper IS NOT NULL;
GO

-- ------------------------------------------------------------ LanGiaoHang (one row per delivery attempt)
IF OBJECT_ID('dbo.LanGiaoHang', 'U') IS NULL
CREATE TABLE dbo.LanGiaoHang (
    MaLanGiao BIGINT IDENTITY(1,1) CONSTRAINT PK_LanGiaoHang PRIMARY KEY,
    MaDonHang INT NOT NULL CONSTRAINT FK_LGH_DonGiao REFERENCES dbo.DonGiaoTanNoi(MaDonHang),
    SoLan INT NOT NULL,
    MaShipper INT NULL CONSTRAINT FK_LGH_Shipper REFERENCES dbo.NguoiGiaoHang(MaShipper),
    BatDauLuc DATETIME2(0) NOT NULL,
    KetThucLuc DATETIME2(0) NULL,
    KetQua VARCHAR(20) NOT NULL CONSTRAINT DF_LGH_KetQua DEFAULT ('IN_PROGRESS'),
    MaLyDo VARCHAR(30) NULL,
    -- written by the shipper; never shown to the buyer or the seller
    GhiChuNoiBo NVARCHAR(500) NULL,
    HenGiaoLaiLuc DATETIME2(0) NULL,
    CONSTRAINT CK_LGH_KetQua CHECK (KetQua IN ('IN_PROGRESS', 'SUCCESS', 'FAILED')),
    CONSTRAINT CK_LGH_LyDo CHECK (MaLyDo IS NULL OR MaLyDo IN ('CUSTOMER_UNREACHABLE', 'CUSTOMER_NOT_HOME', 'CUSTOMER_RESCHEDULE', 'CUSTOMER_REJECTED', 'WRONG_ADDRESS', 'DELIVERY_ISSUE', 'OTHER')),
    CONSTRAINT CK_LGH_LyDoBatBuoc CHECK (KetQua <> 'FAILED' OR MaLyDo IS NOT NULL),
    CONSTRAINT CK_LGH_SoLan CHECK (SoLan >= 1)
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_LGH_DonLan' AND object_id = OBJECT_ID('dbo.LanGiaoHang'))
    CREATE UNIQUE INDEX UX_LGH_DonLan ON dbo.LanGiaoHang(MaDonHang, SoLan);
GO
-- at most one attempt in progress per shipment
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_LGH_MotLanDangGiao' AND object_id = OBJECT_ID('dbo.LanGiaoHang'))
    CREATE UNIQUE INDEX UX_LGH_MotLanDangGiao ON dbo.LanGiaoHang(MaDonHang) WHERE KetQua = 'IN_PROGRESS';
GO

-- ------------------------------------------------------------ BangChungGiaoHang (proof of delivery)
IF OBJECT_ID('dbo.BangChungGiaoHang', 'U') IS NULL
CREATE TABLE dbo.BangChungGiaoHang (
    MaBangChung BIGINT IDENTITY(1,1) CONSTRAINT PK_BangChungGiaoHang PRIMARY KEY,
    MaDonHang INT NOT NULL CONSTRAINT FK_BCGH_DonGiao REFERENCES dbo.DonGiaoTanNoi(MaDonHang),
    MaLanGiao BIGINT NOT NULL CONSTRAINT FK_BCGH_Lan REFERENCES dbo.LanGiaoHang(MaLanGiao),
    LoaiBangChung VARCHAR(20) NOT NULL CONSTRAINT DF_BCGH_Loai DEFAULT ('PHOTO'),
    NhaCungCapLuuTru VARCHAR(20) NOT NULL,
    -- generated by the server, never derived from the client's file name
    KhoaLuuTru VARCHAR(300) NOT NULL,
    LoaiNoiDung VARCHAR(50) NOT NULL,
    KichThuoc BIGINT NOT NULL,
    Sha256 CHAR(64) NOT NULL,
    -- the time the device says the photo was taken; informational only, never trusted
    ChupLuc DATETIME2(0) NULL,
    TaiLenLuc DATETIME2(0) NOT NULL CONSTRAINT DF_BCGH_TaiLen DEFAULT (SYSUTCDATETIME()),
    MaShipper INT NULL CONSTRAINT FK_BCGH_Shipper REFERENCES dbo.NguoiGiaoHang(MaShipper),
    CONSTRAINT CK_BCGH_Loai CHECK (LoaiBangChung IN ('PHOTO', 'OTP', 'SIGNATURE')),
    CONSTRAINT CK_BCGH_NhaCungCap CHECK (NhaCungCapLuuTru IN ('LOCAL', 'AZURE')),
    CONSTRAINT CK_BCGH_KichThuoc CHECK (KichThuoc > 0)
);
GO
-- the same photo uploaded twice for the same attempt is one proof (upload retries are harmless)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_BCGH_LanSha' AND object_id = OBJECT_ID('dbo.BangChungGiaoHang'))
    CREATE UNIQUE INDEX UX_BCGH_LanSha ON dbo.BangChungGiaoHang(MaLanGiao, Sha256);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BCGH_Don' AND object_id = OBJECT_ID('dbo.BangChungGiaoHang'))
    CREATE INDEX IX_BCGH_Don ON dbo.BangChungGiaoHang(MaDonHang);
GO

-- ------------------------------------------------------------ LichSuVanChuyen: who did it, idempotency key
IF COL_LENGTH('dbo.LichSuVanChuyen', 'MaSuKien') IS NULL ALTER TABLE dbo.LichSuVanChuyen ADD MaSuKien UNIQUEIDENTIFIER NULL;
IF COL_LENGTH('dbo.LichSuVanChuyen', 'TrangThaiCu') IS NULL ALTER TABLE dbo.LichSuVanChuyen ADD TrangThaiCu VARCHAR(30) NULL;
IF COL_LENGTH('dbo.LichSuVanChuyen', 'LoaiNguoiThucHien') IS NULL ALTER TABLE dbo.LichSuVanChuyen ADD LoaiNguoiThucHien VARCHAR(20) NULL;
IF COL_LENGTH('dbo.LichSuVanChuyen', 'MaNguoiThucHien') IS NULL ALTER TABLE dbo.LichSuVanChuyen ADD MaNguoiThucHien INT NULL;
IF COL_LENGTH('dbo.LichSuVanChuyen', 'MaLanGiao') IS NULL ALTER TABLE dbo.LichSuVanChuyen ADD MaLanGiao BIGINT NULL;
IF COL_LENGTH('dbo.LichSuVanChuyen', 'MaLyDo') IS NULL ALTER TABLE dbo.LichSuVanChuyen ADD MaLyDo VARCHAR(30) NULL;
GO
-- one history row per event id: the same event can never be recorded (or notified, or completed) twice
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_LSVC_MaSuKien' AND object_id = OBJECT_ID('dbo.LichSuVanChuyen'))
    CREATE UNIQUE INDEX UX_LSVC_MaSuKien ON dbo.LichSuVanChuyen(MaSuKien) WHERE MaSuKien IS NOT NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_LSVC_NguoiThucHien')
    ALTER TABLE dbo.LichSuVanChuyen ADD CONSTRAINT CK_LSVC_NguoiThucHien CHECK (LoaiNguoiThucHien IS NULL OR LoaiNguoiThucHien IN ('SYSTEM', 'SELLER', 'SHIPPER', 'BUYER', 'ADMIN', 'CARRIER', 'SIMULATOR'));
GO

-- ------------------------------------------------------------ HopThuDiVanChuyen (outbox: carrier calls happen after commit)
IF OBJECT_ID('dbo.HopThuDiVanChuyen', 'U') IS NULL
CREATE TABLE dbo.HopThuDiVanChuyen (
    MaOutbox BIGINT IDENTITY(1,1) CONSTRAINT PK_HopThuDi PRIMARY KEY,
    Loai VARCHAR(30) NOT NULL,
    MaDonHang INT NOT NULL CONSTRAINT FK_HTD_DonHang REFERENCES dbo.DonHang(MaDonHang),
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_HTD_TrangThai DEFAULT ('PENDING'),
    SoLanThu INT NOT NULL CONSTRAINT DF_HTD_SoLan DEFAULT (0),
    LanThuTiepTheo DATETIME2(0) NOT NULL CONSTRAINT DF_HTD_Tiep DEFAULT (SYSUTCDATETIME()),
    LoiCuoi NVARCHAR(500) NULL,
    CreatedAt DATETIME2(0) NOT NULL CONSTRAINT DF_HTD_Created DEFAULT (SYSUTCDATETIME()),
    SentAt DATETIME2(0) NULL,
    CONSTRAINT CK_HTD_Loai CHECK (Loai IN ('CARRIER_REGISTER', 'CARRIER_CANCEL')),
    CONSTRAINT CK_HTD_TrangThai CHECK (TrangThai IN ('PENDING', 'SENT', 'FAILED'))
);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_HTD_LoaiDon' AND object_id = OBJECT_ID('dbo.HopThuDiVanChuyen'))
    CREATE UNIQUE INDEX UX_HTD_LoaiDon ON dbo.HopThuDiVanChuyen(Loai, MaDonHang);
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HTD_Due' AND object_id = OBJECT_ID('dbo.HopThuDiVanChuyen'))
    CREATE INDEX IX_HTD_Due ON dbo.HopThuDiVanChuyen(TrangThai, LanThuTiepTheo);
GO
