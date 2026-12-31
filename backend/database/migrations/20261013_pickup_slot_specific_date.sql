IF COL_LENGTH('dbo.KhungGioNhanHang', 'NgayApDung') IS NULL
    ALTER TABLE dbo.KhungGioNhanHang ADD NgayApDung DATE NULL;
GO
