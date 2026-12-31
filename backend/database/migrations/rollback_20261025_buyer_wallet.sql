-- Rollback script for 20261025_buyer_wallet.sql
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'SoCaiViNguoiMua')
    DROP TABLE dbo.SoCaiViNguoiMua;
GO

IF EXISTS (SELECT 1 FROM sys.tables WHERE name = 'ViNguoiMua')
    DROP TABLE dbo.ViNguoiMua;
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_HoanTien_HinhThucHoan' AND parent_object_id = OBJECT_ID('dbo.HoanTien'))
    ALTER TABLE dbo.HoanTien DROP CONSTRAINT CK_HoanTien_HinhThucHoan;
GO

IF COL_LENGTH('dbo.HoanTien', 'HinhThucHoan') IS NOT NULL
BEGIN
    IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_HoanTien_HinhThucHoan')
        ALTER TABLE dbo.HoanTien DROP CONSTRAINT DF_HoanTien_HinhThucHoan;
    ALTER TABLE dbo.HoanTien DROP COLUMN HinhThucHoan;
END
GO

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_GDTT_PhuongThuc' AND parent_object_id = OBJECT_ID('dbo.GiaoDichThanhToan'))
    ALTER TABLE dbo.GiaoDichThanhToan DROP CONSTRAINT CK_GDTT_PhuongThuc;
GO
ALTER TABLE dbo.GiaoDichThanhToan ADD CONSTRAINT CK_GDTT_PhuongThuc CHECK (PhuongThuc IN ('MOMO','CASH','BANK_TRANSFER'));
GO
