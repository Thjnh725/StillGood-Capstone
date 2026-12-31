-- When a store was last locked. After a lock ends, complaints are counted again from this moment, so a store is not
-- locked a second time at once for complaints it already paid for. Additive and re-runnable.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF COL_LENGTH('dbo.CuaHang', 'KhoaTuLuc') IS NULL
    ALTER TABLE dbo.CuaHang ADD KhoaTuLuc DATETIME2(0) NULL;
GO
