/* =====================================================================
   ROLLBACK for 20261021_momo_initiation_lease.sql — DO NOT RUN AUTOMATICALLY. Take a backup first.

   Prefer rolling forward: the migration is additive and the previous API build ignores the new columns.
   Before dropping them, no Create may be in flight (a lease would be lost and the old build could start a second
   Create; MoMo treats a repeated requestId as the same payment, so that is safe but wasteful).
   Rows with TrangThai = 'CANCELLED' (buyer cancelled an unpaid MoMo checkout) are kept: the old build treats them as closed.
   ===================================================================== */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
GO
DECLARE @IUnderstandThisDropsData BIT = 0;   -- change to 1 to proceed
IF @IUnderstandThisDropsData = 0
BEGIN
    PRINT 'Skipped (@IUnderstandThisDropsData = 0).';
    RETURN;
END
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'KhoiTaoDen') IS NOT NULL
   AND EXISTS (SELECT 1 FROM dbo.GiaoDichThanhToan WHERE KhoiTaoDen IS NOT NULL AND PayUrl IS NULL AND TrangThai = 'PENDING' AND KhoiTaoDen > SYSUTCDATETIME())
BEGIN
    RAISERROR('A MoMo Create is in flight (lease not expired). Wait for it to finish, then run again.', 16, 1);
    RETURN;
END
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_GDTT_KhoiTao' AND object_id = OBJECT_ID('dbo.GiaoDichThanhToan'))
    DROP INDEX IX_GDTT_KhoiTao ON dbo.GiaoDichThanhToan;
IF OBJECT_ID('dbo.DF_GDTT_SoLanKhoiTao', 'D') IS NOT NULL
    ALTER TABLE dbo.GiaoDichThanhToan DROP CONSTRAINT DF_GDTT_SoLanKhoiTao;
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'LanDoiSoatCuoi') IS NOT NULL ALTER TABLE dbo.GiaoDichThanhToan DROP COLUMN LanDoiSoatCuoi;
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'SoLanKhoiTao') IS NOT NULL ALTER TABLE dbo.GiaoDichThanhToan DROP COLUMN SoLanKhoiTao;
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'KhoiTaoToken') IS NOT NULL ALTER TABLE dbo.GiaoDichThanhToan DROP COLUMN KhoiTaoToken;
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'KhoiTaoDen') IS NOT NULL ALTER TABLE dbo.GiaoDichThanhToan DROP COLUMN KhoiTaoDen;
PRINT 'MoMo initiation lease columns removed.';
GO
