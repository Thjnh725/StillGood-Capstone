-- Two additions to the complaint flow. Additive and re-runnable; nothing is dropped or rewritten.
--  1. A seller who agreed to a replacement but cannot supply one says so (out of stock / no suitable lot), and the buyer then
--     chooses: take a refund into the StillGood wallet, or let an admin look at it. Both are kept in the history.
--  2. Goods that come back with a refund or a replacement wait for inspection and are NOT put back into sellable stock until
--     the store (or staff) confirms they are fit for resale. The stock is added back at most once.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF COL_LENGTH('dbo.KhieuNai', 'DoiHangKhongCoLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangKhongCoLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangKhongCoLyDo') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangKhongCoLyDo VARCHAR(20) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'DoiHangKhongCoGhiChu') IS NULL
    ALTER TABLE dbo.KhieuNai ADD DoiHangKhongCoGhiChu NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'ChuyenHoanTienLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD ChuyenHoanTienLuc DATETIME2(0) NULL;

IF COL_LENGTH('dbo.KhieuNai', 'HangTraTrangThai') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraTrangThai VARCHAR(20) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HangTraSoLuong') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraSoLuong INT NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HangTraKiemTraLuc') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraKiemTraLuc DATETIME2(0) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HangTraKiemTraBoiLoai') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraKiemTraBoiLoai VARCHAR(10) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HangTraKiemTraBoiId') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraKiemTraBoiId INT NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HangTraGhiChu') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraGhiChu NVARCHAR(500) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'HangTraDaCongKho') IS NULL
    ALTER TABLE dbo.KhieuNai ADD HangTraDaCongKho BIT NOT NULL CONSTRAINT DF_KhieuNai_HangTraDaCongKho DEFAULT (0);
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_HangTraTrangThai' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_HangTraTrangThai CHECK (HangTraTrangThai IS NULL OR HangTraTrangThai IN ('AWAITING_INSPECTION','RESELLABLE','NOT_RESELLABLE'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_DoiHangKhongCoLyDo' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_DoiHangKhongCoLyDo CHECK (DoiHangKhongCoLyDo IS NULL OR DoiHangKhongCoLyDo IN ('OUT_OF_STOCK','NO_SUITABLE_LOT','OTHER'));
-- Only goods that were inspected as resellable can have been added back to stock.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_HangTraKho' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_HangTraKho CHECK (HangTraDaCongKho = 0 OR HangTraTrangThai = 'RESELLABLE');
GO
