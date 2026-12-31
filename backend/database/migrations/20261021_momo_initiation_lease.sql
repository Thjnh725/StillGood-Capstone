/* =====================================================================
   MoMo payment initiation lease. Additive and idempotent: safe to run more than once, never edits or deletes rows.

   Why: MoMoPaymentService.Create used to call the MoMo gateway (1-40 s) INSIDE a Serializable transaction. It now claims
   the payment with a short lease, calls MoMo with no transaction open, then saves the result in a second short
   transaction. These columns hold the lease:
     KhoiTaoDen       lease end; NULL = no Create in flight (every existing row)
     KhoiTaoToken     fencing token: only the Create that owns it may save its result
     SoLanKhoiTao     how many times a Create was started for this payment (diagnostics)
     LanDoiSoatCuoi   last time the recovery worker queried MoMo about this payment (diagnostics, never a state change)
   GiaoDichThanhToan.TrangThai gets no new value for INITIATING (it is PENDING + PayUrl IS NULL + KhoiTaoDen set), and
   a buyer-cancelled MoMo checkout is written as TrangThai = 'CANCELLED' (the column has no CHECK constraint).
   Existing rows are untouched: KhoiTaoDen NULL means "not started" (or "already has a PayUrl").

   Run:  sqlcmd -S <server> -d <db> -E -C -I -b -i 20261021_momo_initiation_lease.sql
   (-I = QUOTED_IDENTIFIER, needed for the filtered index; -b = stop on the first error)
   ===================================================================== */
SET QUOTED_IDENTIFIER ON;
GO
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'KhoiTaoDen') IS NULL
    ALTER TABLE dbo.GiaoDichThanhToan ADD KhoiTaoDen DATETIME2(0) NULL;
GO
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'KhoiTaoToken') IS NULL
    ALTER TABLE dbo.GiaoDichThanhToan ADD KhoiTaoToken UNIQUEIDENTIFIER NULL;
GO
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'SoLanKhoiTao') IS NULL
    ALTER TABLE dbo.GiaoDichThanhToan ADD SoLanKhoiTao INT NOT NULL CONSTRAINT DF_GDTT_SoLanKhoiTao DEFAULT (0);
GO
IF COL_LENGTH('dbo.GiaoDichThanhToan', 'LanDoiSoatCuoi') IS NULL
    ALTER TABLE dbo.GiaoDichThanhToan ADD LanDoiSoatCuoi DATETIME2(0) NULL;
GO
-- The recovery worker's scan: payments whose Create lease is set (in flight or stale) and that still have no PayUrl.
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_GDTT_KhoiTao' AND object_id = OBJECT_ID('dbo.GiaoDichThanhToan'))
    CREATE INDEX IX_GDTT_KhoiTao ON dbo.GiaoDichThanhToan(KhoiTaoDen)
    WHERE TrangThai = 'PENDING' AND PayUrl IS NULL AND KhoiTaoDen IS NOT NULL;
GO
