-- Buyer-seller chat: one conversation thread per (buyer, store) pair,
-- reused across all orders. Messages are sent/broadcast over SignalR
-- (ChatHub) and persisted here for history + unread counts.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO
IF OBJECT_ID('dbo.CuocTroChuyen', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.CuocTroChuyen (
        MaCuocTroChuyen INT IDENTITY(1,1) PRIMARY KEY,
        MaNguoiMua INT NOT NULL REFERENCES dbo.NguoiMua(MaNguoiMua),
        MaCuaHang INT NOT NULL REFERENCES dbo.CuaHang(MaCuaHang),
        CreatedAt DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
        UpdatedAt DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT UQ_CuocTroChuyen_Buyer_Store UNIQUE (MaNguoiMua, MaCuaHang)
    );
END
GO
IF OBJECT_ID('dbo.TinNhan', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.TinNhan (
        MaTinNhan INT IDENTITY(1,1) PRIMARY KEY,
        MaCuocTroChuyen INT NOT NULL REFERENCES dbo.CuocTroChuyen(MaCuocTroChuyen),
        NguoiGuiLoai NVARCHAR(10) NOT NULL,
        NguoiGuiId INT NOT NULL,
        NoiDung NVARCHAR(2000) NOT NULL,
        DaDoc BIT NOT NULL DEFAULT 0,
        ThoiGian DATETIME2(0) NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX IX_TinNhan_Conversation ON dbo.TinNhan(MaCuocTroChuyen, ThoiGian);
END
GO
COMMIT;
