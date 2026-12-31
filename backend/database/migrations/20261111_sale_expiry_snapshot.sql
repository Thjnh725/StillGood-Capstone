-- Additive only. Historical rows remain NULL: current lot expiry is not historical evidence.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.ChiTietDonHang', 'MucDoCanHanLucBan') IS NULL
    ALTER TABLE dbo.ChiTietDonHang ADD MucDoCanHanLucBan VARCHAR(30) NULL;
IF COL_LENGTH('dbo.ChiTietDonHang', 'HanSuDungLucBan') IS NULL
    ALTER TABLE dbo.ChiTietDonHang ADD HanSuDungLucBan DATETIME2(0) NULL;
IF COL_LENGTH('dbo.ChiTietDonHang', 'ThoiDiemBan') IS NULL
    ALTER TABLE dbo.ChiTietDonHang ADD ThoiDiemBan DATETIME2(0) NULL;
COMMIT;
