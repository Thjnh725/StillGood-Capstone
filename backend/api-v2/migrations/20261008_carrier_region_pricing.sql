-- Lets AutoAssignCarrier pick by served region and base cost instead of only
-- delivery success rate. KhuVucPhucVu holds Tỉnh/Thành phố names (the 2025
-- administrative reform dropped quận/huyện, so addresses only carry
-- Tỉnh/Thành phố + Phường/Xã now) — comma-separated, matched by substring
-- against the order's delivery address. NULL means "serves everywhere",
-- so existing single-carrier setups need no data entry to keep working.
IF COL_LENGTH('dbo.DonViVanChuyen', 'KhuVucPhucVu') IS NULL
    ALTER TABLE dbo.DonViVanChuyen ADD KhuVucPhucVu NVARCHAR(400) NULL;
GO
IF COL_LENGTH('dbo.DonViVanChuyen', 'CuocCoBan') IS NULL
    ALTER TABLE dbo.DonViVanChuyen ADD CuocCoBan DECIMAL(18,2) NULL;
GO
IF COL_LENGTH('dbo.DonViVanChuyen', 'UuTien') IS NULL
    ALTER TABLE dbo.DonViVanChuyen ADD UuTien INT NOT NULL CONSTRAINT DF_DVVC_UuTien DEFAULT (100);
GO
