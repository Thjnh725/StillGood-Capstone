-- Free-shipping platform vouchers.
-- Idempotent and additive: every new column is NOT NULL with a default, so existing vouchers/orders keep reading
-- and the previous API build keeps working against the new schema.
--
-- What this adds
--  * KhuyenMai.LoaiUuDai               : GIAM_GIA (discount on goods, the existing behaviour) | FREESHIP
--                                        (covers part of the shipping fee). A FREESHIP voucher is always a
--                                        platform (SAN) voucher; LoaiGiam/GiaTri/GiamToiDa are read as the
--                                        amount (or percent, capped by GiamToiDa) of the shipping fee it covers.
--  * DonHang.GiamPhiVanChuyen          : shipping fee the platform covered on this order (snapshot).
--                                        DonHang.PhiVanChuyen stays what the BUYER pays (fee - this), so
--                                        CK_DonHang_Tien and CK_NhomDonHang_Tien hold unchanged; the carrier's
--                                        full fee stays in DonGiaoTanNoi.PhiVanChuyen.
--  * SuDungKhuyenMai.SoTienGiamPhiVanChuyen : the same figure on the voucher-usage row.
--                                        SoTienGiam / SoTienGiamNguoiBan / SoTienGiamSan keep meaning
--                                        "discount on goods", so settlement and refunds are untouched.
SET QUOTED_IDENTIFIER ON;
GO

IF COL_LENGTH('dbo.KhuyenMai', 'LoaiUuDai') IS NULL
    ALTER TABLE dbo.KhuyenMai ADD LoaiUuDai VARCHAR(12) NOT NULL CONSTRAINT DF_KhuyenMai_LoaiUuDai DEFAULT ('GIAM_GIA');
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_LoaiUuDai')
    ALTER TABLE dbo.KhuyenMai ADD CONSTRAINT CK_KhuyenMai_LoaiUuDai CHECK (LoaiUuDai IN ('GIAM_GIA', 'FREESHIP'));
GO
-- Only the marketplace can fund a free-shipping offer.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhuyenMai_FreeshipSan')
    ALTER TABLE dbo.KhuyenMai ADD CONSTRAINT CK_KhuyenMai_FreeshipSan CHECK (LoaiUuDai <> 'FREESHIP' OR PhamVi = 'SAN');
GO

IF COL_LENGTH('dbo.DonHang', 'GiamPhiVanChuyen') IS NULL
    ALTER TABLE dbo.DonHang ADD GiamPhiVanChuyen DECIMAL(18,2) NOT NULL CONSTRAINT DF_DonHang_GiamPhiVanChuyen DEFAULT (0);
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_DonHang_GiamPhiVanChuyen')
    ALTER TABLE dbo.DonHang ADD CONSTRAINT CK_DonHang_GiamPhiVanChuyen CHECK (GiamPhiVanChuyen >= 0);
GO

IF COL_LENGTH('dbo.SuDungKhuyenMai', 'SoTienGiamPhiVanChuyen') IS NULL
    ALTER TABLE dbo.SuDungKhuyenMai ADD SoTienGiamPhiVanChuyen DECIMAL(18,2) NOT NULL CONSTRAINT DF_SuDung_GiamPhiVanChuyen DEFAULT (0);
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_SuDung_GiamPhiVanChuyen')
    ALTER TABLE dbo.SuDungKhuyenMai ADD CONSTRAINT CK_SuDung_GiamPhiVanChuyen CHECK (SoTienGiamPhiVanChuyen >= 0);
GO
PRINT 'Free-shipping vouchers: schema ready.';
GO
