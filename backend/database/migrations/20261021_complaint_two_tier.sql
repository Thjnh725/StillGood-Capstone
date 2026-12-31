-- Two-tier complaint flow: a buyer's request starts as an exchange/refund request between buyer and seller (Tang = 1)
-- and only becomes a complaint decided by an admin (Tang = 2) when the seller refuses, stays silent, or fails to deliver.
-- Additive and re-runnable. Run on the existing database BEFORE deploying the API build that contains this change.
-- Every complaint that already exists is given Tang = 2 (the old flow): its status, fee, violation points and
-- history are left exactly as they are, and no row is rewritten except for that default.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------- KhieuNai ---------- */
IF COL_LENGTH('dbo.KhieuNai', 'Tang') IS NULL
    ALTER TABLE dbo.KhieuNai ADD Tang TINYINT NOT NULL CONSTRAINT DF_KhieuNai_Tang DEFAULT (2);
-- What the buyer asked for when filing (REPLACE or FULL_REFUND). NULL on complaints filed before this change.
IF COL_LENGTH('dbo.KhieuNai', 'PhuongAnMongMuon') IS NULL
    ALTER TABLE dbo.KhieuNai ADD PhuongAnMongMuon VARCHAR(30) NULL;
-- When and why a tier-1 request became a complaint.
IF COL_LENGTH('dbo.KhieuNai', 'LenTangLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD LenTangLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'LenTangLyDo') IS NULL
    ALTER TABLE dbo.KhieuNai ADD LenTangLyDo VARCHAR(30) NULL;
-- Why a complaint was closed when that matters for the rules (WITHDRAWN allows a limited re-filing).
IF COL_LENGTH('dbo.KhieuNai', 'LyDoDong') IS NULL
    ALTER TABLE dbo.KhieuNai ADD LyDoDong VARCHAR(30) NULL;
-- Seller must hand over the replacement before this moment (tier 1 only).
IF COL_LENGTH('dbo.KhieuNai', 'HanGiaoHangDoi') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanGiaoHangDoi DATETIME2(0) NULL;
-- Replacement hand-over details and the buyer's / admin's follow-up. Nothing here is carrier data: the system has
-- no carrier tracking for replacement goods, so receipt is only ever confirmed by the buyer or verified by an admin.
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangHinhThuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangHinhThuc VARCHAR(10) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangChuaNhanLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangChuaNhanLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangChuaNhanGhiChu') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangChuaNhanGhiChu NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangQuaHanLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangQuaHanLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangXacMinhLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangXacMinhLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangXacMinhGhiChu') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangXacMinhGhiChu NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangXacMinhUrl') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangXacMinhUrl NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'MaNhanVienXacMinh') IS NULL
    ALTER TABLE dbo.KhieuNai ADD MaNhanVienXacMinh INT NULL CONSTRAINT FK_KhieuNai_NhanVienXacMinh REFERENCES dbo.NhanVien(MaNhanVien);
-- Who appealed the last decision (SELLER against an acceptance, BUYER against a rejection), and the buyer's one-time review right.
IF COL_LENGTH('dbo.KhieuNai', 'KhangNghiBoi') IS NULL
    ALTER TABLE dbo.KhieuNai ADD KhangNghiBoi VARCHAR(10) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'NguoiMuaKhangNghi') IS NULL
    ALTER TABLE dbo.KhieuNai ADD NguoiMuaKhangNghi BIT NOT NULL CONSTRAINT DF_KhieuNai_NguoiMuaKhangNghi DEFAULT (0);
IF COL_LENGTH('dbo.KhieuNai', 'HanXemXetLaiNguoiMua') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanXemXetLaiNguoiMua DATETIME2(0) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_Tang' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_Tang CHECK (Tang IN (1, 2));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_PhuongAnMongMuon' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_PhuongAnMongMuon CHECK (PhuongAnMongMuon IS NULL OR PhuongAnMongMuon IN ('REPLACE','FULL_REFUND'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_DoiHangHinhThuc' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_DoiHangHinhThuc CHECK (DoiHangHinhThuc IS NULL OR DoiHangHinhThuc IN ('SHIP','HAND'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_KhangNghiBoi' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_KhangNghiBoi CHECK (KhangNghiBoi IS NULL OR KhangNghiBoi IN ('SELLER','BUYER'));
GO

/* ---------- HoanTien: at most one refund in flight per complaint ---------- */
-- A tier-1 refund is created by the system the moment the seller agrees. This index is what stops two requests (or a
-- request and a worker pass) from creating two refunds for the same complaint. Old data may already hold several
-- in-flight refunds for one complaint; history is never rewritten, so in that case the index is skipped (the API still
-- checks before it inserts) and a message says so.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_HoanTien_KhieuNai_DangXuLy' AND object_id = OBJECT_ID('dbo.HoanTien'))
BEGIN
    IF EXISTS (SELECT MaKhieuNai FROM dbo.HoanTien WHERE MaKhieuNai IS NOT NULL AND TrangThai IN ('PENDING','PROCESSING') GROUP BY MaKhieuNai HAVING COUNT(*) > 1)
        PRINT 'Skipped IX_HoanTien_KhieuNai_DangXuLy: existing data already has more than one in-flight refund for a complaint. Fix the data, then rerun.';
    ELSE
        CREATE UNIQUE INDEX IX_HoanTien_KhieuNai_DangXuLy ON dbo.HoanTien(MaKhieuNai) WHERE MaKhieuNai IS NOT NULL AND TrangThai IN ('PENDING','PROCESSING');
END;
GO

/* ---------- Support the worker and the resubmission rule ---------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_KhieuNai_ChiTietDonHang' AND object_id = OBJECT_ID('dbo.KhieuNai'))
    CREATE INDEX IX_KhieuNai_ChiTietDonHang ON dbo.KhieuNai(MaChiTietDonHang, TrangThai);
GO
