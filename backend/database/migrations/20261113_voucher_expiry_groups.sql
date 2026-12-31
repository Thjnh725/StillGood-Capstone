-- Optional current-lot eligibility. NULL preserves every existing voucher's scope.
SET XACT_ABORT ON;
IF COL_LENGTH('dbo.KhuyenMai', 'NhomHanSuDung') IS NULL
    ALTER TABLE dbo.KhuyenMai ADD NhomHanSuDung VARCHAR(100) NULL;
