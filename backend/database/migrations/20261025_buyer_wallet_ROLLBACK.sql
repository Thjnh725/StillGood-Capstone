-- Undo 20261025_buyer_wallet.sql. Run only AFTER deploying an API build that does not use the buyer wallet.
-- WARNING: this deletes every buyer wallet balance and its ledger. Money held in wallets is lost unless it was paid out another way first.
-- Refunds already credited to a wallet stay marked WALLET until the column is dropped; wallet-paid payments keep their rows (PhuongThuc 'WALLET'),
-- so the CK_GDTT_PhuongThuc constraint is only narrowed again when no such payment exists.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO
IF OBJECT_ID('dbo.SoCaiViNguoiMua') IS NOT NULL DROP TABLE dbo.SoCaiViNguoiMua;
IF OBJECT_ID('dbo.ViNguoiMua') IS NOT NULL DROP TABLE dbo.ViNguoiMua;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_HoanTien_HinhThucHoan' AND parent_object_id = OBJECT_ID('dbo.HoanTien'))
    ALTER TABLE dbo.HoanTien DROP CONSTRAINT CK_HoanTien_HinhThucHoan;
IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = 'DF_HoanTien_HinhThucHoan')
    ALTER TABLE dbo.HoanTien DROP CONSTRAINT DF_HoanTien_HinhThucHoan;
IF COL_LENGTH('dbo.HoanTien', 'HinhThucHoan') IS NOT NULL
    ALTER TABLE dbo.HoanTien DROP COLUMN HinhThucHoan;
GO
IF NOT EXISTS (SELECT 1 FROM dbo.GiaoDichThanhToan WHERE PhuongThuc = 'WALLET')
BEGIN
    IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_GDTT_PhuongThuc' AND parent_object_id = OBJECT_ID('dbo.GiaoDichThanhToan'))
        ALTER TABLE dbo.GiaoDichThanhToan DROP CONSTRAINT CK_GDTT_PhuongThuc;
    ALTER TABLE dbo.GiaoDichThanhToan ADD CONSTRAINT CK_GDTT_PhuongThuc CHECK (PhuongThuc IN ('MOMO','CASH','BANK_TRANSFER'));
END
ELSE PRINT 'Kept CK_GDTT_PhuongThuc wide: wallet-paid payments still exist.';
GO
