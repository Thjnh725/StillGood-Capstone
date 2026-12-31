-- Complaint flow v2: seller response, one-shot appeal, deadlines, replacement
-- tracking, refund confirmation evidence and one processing fee per complaint.
-- Additive and re-runnable. Run on the existing database BEFORE deploying the
-- API build that contains this change; the API fails with 500 on the complaint,
-- refund and wallet routes until these columns exist.
-- Existing complaints keep working: new date columns stay NULL for them, and the
-- code treats a NULL deadline as "no deadline".
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------- KhieuNai ---------- */
IF COL_LENGTH('dbo.KhieuNai', 'HanTiepNhan') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanTiepNhan DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HanBoSungBangChung') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanBoSungBangChung DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HanPhanHoiNguoiBan') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanPhanHoiNguoiBan DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HanKhangNghi') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HanKhangNghi DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DaKhangNghi') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DaKhangNghi BIT NOT NULL CONSTRAINT DF_KhieuNai_DaKhangNghi DEFAULT (0);
IF COL_LENGTH('dbo.KhieuNai', 'NguoiBanChapNhanLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD NguoiBanChapNhanLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'MaNhanVienQuyetDinh') IS NULL
    ALTER TABLE dbo.KhieuNai ADD MaNhanVienQuyetDinh INT NULL CONSTRAINT FK_KhieuNai_NhanVienQuyetDinh REFERENCES dbo.NhanVien(MaNhanVien);
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangGiaoLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangGiaoLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangMaVanDon') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangMaVanDon NVARCHAR(100) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangGhiChu') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangGhiChu NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangNhanLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangNhanLuc DATETIME2(0) NULL;
GO

-- Two new statuses: AWAITING_SELLER (seller may respond) and APPEALED (seller appealed an acceptance).
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_TrangThai' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai DROP CONSTRAINT CK_KhieuNai_TrangThai;
ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_TrangThai CHECK (TrangThai IN
    ('SUBMITTED','NEEDS_EVIDENCE','AWAITING_SELLER','IN_REVIEW','ACCEPTED','APPEALED','REJECTED','RESOLVING','RESOLVED','CLOSED'));
GO

-- Complaints already open get a deadline counted from the moment of migration, not from the past,
-- so nothing is closed the instant the worker starts.
UPDATE dbo.KhieuNai SET HanTiepNhan = DATEADD(HOUR, 24, SYSUTCDATETIME())
    WHERE HanTiepNhan IS NULL AND TrangThai IN ('SUBMITTED');
UPDATE dbo.KhieuNai SET HanBoSungBangChung = DATEADD(DAY, 4, SYSUTCDATETIME())
    WHERE HanBoSungBangChung IS NULL AND TrangThai = 'NEEDS_EVIDENCE';
GO

/* ---------- HinhAnhKhieuNai: who uploaded the file ---------- */
IF COL_LENGTH('dbo.HinhAnhKhieuNai', 'NguoiTaiLen') IS NULL
    ALTER TABLE dbo.HinhAnhKhieuNai ADD NguoiTaiLen VARCHAR(10) NOT NULL CONSTRAINT DF_HinhAnhKhieuNai_NguoiTaiLen DEFAULT ('BUYER');
GO

/* ---------- HoanTien: who created / confirmed, and proof of the transfer ---------- */
IF COL_LENGTH('dbo.HoanTien', 'MaNhanVienTao') IS NULL
    ALTER TABLE dbo.HoanTien ADD MaNhanVienTao INT NULL CONSTRAINT FK_HoanTien_NhanVienTao REFERENCES dbo.NhanVien(MaNhanVien);
IF COL_LENGTH('dbo.HoanTien', 'MaNhanVienXacNhan') IS NULL
    ALTER TABLE dbo.HoanTien ADD MaNhanVienXacNhan INT NULL CONSTRAINT FK_HoanTien_NhanVienXacNhan REFERENCES dbo.NhanVien(MaNhanVien);
IF COL_LENGTH('dbo.HoanTien', 'ChungTuUrl') IS NULL
    ALTER TABLE dbo.HoanTien ADD ChungTuUrl NVARCHAR(500) NULL;
GO

/* ---------- SoCaiVi: link a ledger line to a complaint so the fee is charged once per complaint ---------- */
IF COL_LENGTH('dbo.SoCaiVi', 'MaKhieuNai') IS NULL
    ALTER TABLE dbo.SoCaiVi ADD MaKhieuNai INT NULL CONSTRAINT FK_SoCai_KhieuNai REFERENCES dbo.KhieuNai(MaKhieuNai);
GO
-- Ledger lines written before this migration have MaKhieuNai NULL; back-fill it from their refund.
UPDATE s SET s.MaKhieuNai = h.MaKhieuNai
    FROM dbo.SoCaiVi s JOIN dbo.HoanTien h ON h.MaHoanTien = s.MaHoanTien
    WHERE s.MaKhieuNai IS NULL AND s.LoaiBut = 'PHI_XU_LY_KHIEU_NAI' AND h.MaKhieuNai IS NOT NULL;
GO
-- One fee per complaint is enforced by a unique index. Before this change the fee was booked per refund, so old data may
-- already hold several fee lines for the same complaint; history is never rewritten, so in that case the index is skipped
-- (the API still books at most one fee per complaint) and a message says so.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SoCaiVi_KhieuNai_Phi' AND object_id = OBJECT_ID('dbo.SoCaiVi'))
BEGIN
    IF EXISTS (SELECT MaKhieuNai FROM dbo.SoCaiVi WHERE LoaiBut = 'PHI_XU_LY_KHIEU_NAI' AND MaKhieuNai IS NOT NULL GROUP BY MaKhieuNai HAVING COUNT(*) > 1)
        PRINT 'Skipped IX_SoCaiVi_KhieuNai_Phi: existing data already has more than one complaint fee for a complaint. Fix the data, then rerun.';
    ELSE
        CREATE UNIQUE INDEX IX_SoCaiVi_KhieuNai_Phi ON dbo.SoCaiVi(MaKhieuNai) WHERE LoaiBut = 'PHI_XU_LY_KHIEU_NAI' AND MaKhieuNai IS NOT NULL;
END;
GO

/* ---------- Support the deadline worker ---------- */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_KhieuNai_ChuyenHan' AND object_id = OBJECT_ID('dbo.KhieuNai'))
    CREATE INDEX IX_KhieuNai_ChuyenHan ON dbo.KhieuNai(TrangThai, HanBoSungBangChung, HanPhanHoiNguoiBan);
GO
