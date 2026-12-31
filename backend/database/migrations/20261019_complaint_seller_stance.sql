-- The seller's stance on a complaint (agree / disagree) and, when they agree, the settlement they propose.
-- Additive and re-runnable. Run before deploying the API build that contains this change.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF COL_LENGTH('dbo.KhieuNai', 'NguoiBanQuanDiem') IS NULL
    ALTER TABLE dbo.KhieuNai ADD NguoiBanQuanDiem VARCHAR(10) NULL;
IF COL_LENGTH('dbo.KhieuNai', 'NguoiBanDeNghi') IS NULL
    ALTER TABLE dbo.KhieuNai ADD NguoiBanDeNghi VARCHAR(30) NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_NguoiBanQuanDiem' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_NguoiBanQuanDiem CHECK (NguoiBanQuanDiem IS NULL OR NguoiBanQuanDiem IN ('AGREE','DISAGREE'));
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_KhieuNai_NguoiBanDeNghi' AND parent_object_id = OBJECT_ID('dbo.KhieuNai'))
    ALTER TABLE dbo.KhieuNai ADD CONSTRAINT CK_KhieuNai_NguoiBanDeNghi CHECK (NguoiBanDeNghi IS NULL OR NguoiBanDeNghi IN ('REPLACE','PARTIAL_REFUND','FULL_REFUND'));
GO
