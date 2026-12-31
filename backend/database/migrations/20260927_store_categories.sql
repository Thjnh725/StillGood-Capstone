-- Run once to let sellers create their own product categories, scoped to their store.
-- Additive; existing categories become shared (MaCuaHang stays NULL) and keep working as before.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH('dbo.DanhMuc', 'MaCuaHang') IS NULL
BEGIN
    ALTER TABLE dbo.DanhMuc ADD MaCuaHang INT NULL;
    ALTER TABLE dbo.DanhMuc ADD CONSTRAINT FK_DanhMuc_CuaHang FOREIGN KEY (MaCuaHang) REFERENCES dbo.CuaHang(MaCuaHang);
END;
IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = 'UQ_DanhMuc_Ten' AND parent_object_id = OBJECT_ID('dbo.DanhMuc'))
BEGIN
    ALTER TABLE dbo.DanhMuc DROP CONSTRAINT UQ_DanhMuc_Ten;
    ALTER TABLE dbo.DanhMuc ADD CONSTRAINT UQ_DanhMuc_Ten UNIQUE (TenDanhMuc, MaCuaHang);
END;
COMMIT;
