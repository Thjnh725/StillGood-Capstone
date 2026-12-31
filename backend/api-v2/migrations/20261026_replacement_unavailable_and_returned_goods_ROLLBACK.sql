-- Removes the columns added by 20261026_replacement_unavailable_and_returned_goods.sql. Stock already added back stays as it is.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_HangTraKho') ALTER TABLE dbo.KhieuNai DROP CONSTRAINT CK_KhieuNai_HangTraKho;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_HangTraTrangThai') ALTER TABLE dbo.KhieuNai DROP CONSTRAINT CK_KhieuNai_HangTraTrangThai;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_DoiHangKhongCoLyDo') ALTER TABLE dbo.KhieuNai DROP CONSTRAINT CK_KhieuNai_DoiHangKhongCoLyDo;
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_KhieuNai_HangTraDaCongKho') ALTER TABLE dbo.KhieuNai DROP CONSTRAINT DF_KhieuNai_HangTraDaCongKho;
GO
DECLARE @c TABLE (n SYSNAME);
INSERT @c VALUES ('DoiHangKhongCoLuc'),('DoiHangKhongCoLyDo'),('DoiHangKhongCoGhiChu'),('ChuyenHoanTienLuc'),('HangTraTrangThai'),('HangTraSoLuong'),
  ('HangTraKiemTraLuc'),('HangTraKiemTraBoiLoai'),('HangTraKiemTraBoiId'),('HangTraGhiChu'),('HangTraDaCongKho');
DECLARE @n SYSNAME, @sql NVARCHAR(400);
DECLARE k CURSOR FOR SELECT n FROM @c;
OPEN k; FETCH NEXT FROM k INTO @n;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF COL_LENGTH('dbo.KhieuNai', @n) IS NOT NULL
    BEGIN SET @sql = N'ALTER TABLE dbo.KhieuNai DROP COLUMN ' + QUOTENAME(@n); EXEC (@sql); END;
    FETCH NEXT FROM k INTO @n;
END;
CLOSE k; DEALLOCATE k;
GO
