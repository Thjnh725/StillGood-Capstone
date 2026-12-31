-- Claim window by remaining shelf life, special-problem reports, replacement expiry, and manual refunds that need the
-- buyer's bank details. There is no buyer wallet: the refund is a bank transfer an admin makes outside the website.
-- Additive and re-runnable. Run on the existing database BEFORE deploying the API build that contains this change.
-- Existing complaints and refunds keep working: new columns are NULL/0 for them, and a refund created before this
-- change does not need bank details (YeuCauNganHang = 0) so it is not blocked half-way.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------- KhieuNai ---------- */
-- A report of a special problem after (or regardless of) the ordinary window; an admin always decides it.
IF COL_LENGTH('dbo.KhieuNai', 'LaNgoaiLe') IS NULL
    ALTER TABLE dbo.KhieuNai ADD LaNgoaiLe BIT NOT NULL CONSTRAINT DF_KhieuNai_LaNgoaiLe DEFAULT (0);
IF COL_LENGTH('dbo.KhieuNai', 'LyDoNgoaiLe') IS NULL
    ALTER TABLE dbo.KhieuNai ADD LyDoNgoaiLe VARCHAR(30) NULL;
-- A follow-up request about a replacement points at the request it replaced.
IF COL_LENGTH('dbo.KhieuNai', 'MaKhieuNaiGoc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD MaKhieuNaiGoc INT NULL CONSTRAINT FK_KhieuNai_KhieuNaiGoc REFERENCES dbo.KhieuNai(MaKhieuNai);
-- What the window was based on when the request was filed (kept for audit; the rule itself lives in the API).
IF COL_LENGTH('dbo.KhieuNai', 'NhomHanSuDung') IS NULL
    ALTER TABLE dbo.KhieuNai ADD NhomHanSuDung VARCHAR(20) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'SoNgayConHan') IS NULL
    ALTER TABLE dbo.KhieuNai ADD SoNgayConHan INT NULL;
IF COL_LENGTH('dbo.KhieuNai', 'ThoiGianNhanHang') IS NULL
    ALTER TABLE dbo.KhieuNai ADD ThoiGianNhanHang DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HanGuiKhieuNai') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanGuiKhieuNai DATETIME2(0) NULL;
-- Replacement goods: expiry date and lot code of what was actually handed over.
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangHanSuDung') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangHanSuDung DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangMaLo') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangMaLo NVARCHAR(50) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_LyDoNgoaiLe' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_LyDoNgoaiLe CHECK (LyDoNgoaiLe IS NULL OR LyDoNgoaiLe IN ('HIDDEN_DEFECT','EXPIRY_MISMATCH','FOOD_SAFETY','EXPIRED_AT_DELIVERY','LEGAL'));
GO

/* ---------- HoanTien: wait for the buyer's bank details ---------- */
IF COL_LENGTH('dbo.HoanTien', 'YeuCauNganHang') IS NULL
    ALTER TABLE dbo.HoanTien ADD YeuCauNganHang BIT NOT NULL CONSTRAINT DF_HoanTien_YeuCauNganHang DEFAULT (0);
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_HoanTien_TrangThai' AND parent_object_id = OBJECT_ID('dbo.HoanTien'))
    ALTER TABLE dbo.HoanTien DROP CONSTRAINT CK_HoanTien_TrangThai;
ALTER TABLE dbo.HoanTien ADD CONSTRAINT CK_HoanTien_TrangThai CHECK (TrangThai IN ('AWAITING_BANK_INFO','PENDING','PROCESSING','SUCCEEDED','FAILED','CANCELLED'));
GO
-- At most one refund in flight per complaint, now counting the one that is waiting for bank details.
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HoanTien_KhieuNai_DangXuLy' AND object_id = OBJECT_ID('dbo.HoanTien'))
    DROP INDEX IX_HoanTien_KhieuNai_DangXuLy ON dbo.HoanTien;
IF EXISTS (SELECT MaKhieuNai FROM dbo.HoanTien WHERE MaKhieuNai IS NOT NULL AND TrangThai IN ('AWAITING_BANK_INFO','PENDING','PROCESSING') GROUP BY MaKhieuNai HAVING COUNT(*) > 1)
    PRINT 'Skipped IX_HoanTien_KhieuNai_DangXuLy: existing data already has more than one in-flight refund for a complaint. Fix the data, then rerun.';
ELSE
    CREATE UNIQUE INDEX IX_HoanTien_KhieuNai_DangXuLy ON dbo.HoanTien(MaKhieuNai) WHERE MaKhieuNai IS NOT NULL AND TrangThai IN ('AWAITING_BANK_INFO','PENDING','PROCESSING');
GO

/* ---------- Bank details of the buyer for one refund ---------- */
-- The account number is stored encrypted (SoTaiKhoanMaHoa) with the last four digits kept apart for masked display.
-- Only the buyer who owns the complaint can write it; only staff/admin can read it, and every read is logged.
IF OBJECT_ID('dbo.ThongTinNganHangHoanTien') IS NULL
BEGIN
    CREATE TABLE dbo.ThongTinNganHangHoanTien (
        MaThongTin INT IDENTITY(1,1) CONSTRAINT PK_ThongTinNganHangHoanTien PRIMARY KEY,
        MaKhieuNai INT NOT NULL CONSTRAINT FK_NganHang_KhieuNai REFERENCES dbo.KhieuNai(MaKhieuNai),
        MaNguoiMua INT NOT NULL CONSTRAINT FK_NganHang_NguoiMua REFERENCES dbo.NguoiMua(MaNguoiMua),
        TenNganHang NVARCHAR(100) NOT NULL,
        SoTaiKhoanMaHoa NVARCHAR(500) NOT NULL,
        SoTaiKhoanCuoi VARCHAR(4) NOT NULL,
        TenChuTaiKhoan NVARCHAR(100) NOT NULL,
        NgayTao DATETIME2(0) NOT NULL CONSTRAINT DF_NganHang_NgayTao DEFAULT (SYSUTCDATETIME()),
        NgayCapNhat DATETIME2(0) NOT NULL CONSTRAINT DF_NganHang_NgayCapNhat DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT UQ_NganHang_KhieuNai UNIQUE (MaKhieuNai)
    );
END;
GO
IF OBJECT_ID('dbo.NhatKyTruyCapNganHang') IS NULL
BEGIN
    CREATE TABLE dbo.NhatKyTruyCapNganHang (
        MaNhatKy BIGINT IDENTITY(1,1) CONSTRAINT PK_NhatKyTruyCapNganHang PRIMARY KEY,
        MaKhieuNai INT NOT NULL CONSTRAINT FK_NhatKyNganHang_KhieuNai REFERENCES dbo.KhieuNai(MaKhieuNai),
        MaNhanVien INT NOT NULL CONSTRAINT FK_NhatKyNganHang_NhanVien REFERENCES dbo.NhanVien(MaNhanVien),
        HanhDong VARCHAR(20) NOT NULL,
        ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_NhatKyNganHang_ThoiGian DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT CK_NhatKyNganHang_HanhDong CHECK (HanhDong IN ('XEM'))
    );
    CREATE INDEX IX_NhatKyNganHang_KhieuNai ON dbo.NhatKyTruyCapNganHang(MaKhieuNai, ThoiGian);
END;
GO
