IF OBJECT_ID('dbo.ThongBao', 'U') IS NULL
CREATE TABLE dbo.ThongBao (
    MaThongBao BIGINT IDENTITY(1,1) CONSTRAINT PK_ThongBao PRIMARY KEY,
    VaiTroNhan VARCHAR(10) NOT NULL,
    MaNguoiNhan INT NOT NULL,
    Loai VARCHAR(50) NOT NULL,
    TieuDe NVARCHAR(200) NOT NULL,
    NoiDung NVARCHAR(1000) NOT NULL,
    DuLieu NVARCHAR(MAX) NULL,
    DaDoc BIT NOT NULL CONSTRAINT DF_ThongBao_DaDoc DEFAULT (0),
    ThoiGianTao DATETIME2(0) NOT NULL CONSTRAINT DF_ThongBao_ThoiGian DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT CK_ThongBao_VaiTro CHECK (VaiTroNhan IN ('BUYER', 'SELLER')),
    CONSTRAINT CK_ThongBao_DuLieu CHECK (DuLieu IS NULL OR ISJSON(DuLieu) = 1)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_ThongBao_NguoiNhan' AND object_id = OBJECT_ID('dbo.ThongBao'))
CREATE INDEX IX_ThongBao_NguoiNhan ON dbo.ThongBao (VaiTroNhan, MaNguoiNhan, DaDoc, ThoiGianTao DESC);
