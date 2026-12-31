IF OBJECT_ID('dbo.KhungGioNhanHang', 'U') IS NULL
CREATE TABLE dbo.KhungGioNhanHang (
    MaKhungGio INT IDENTITY(1,1) CONSTRAINT PK_KhungGioNhanHang PRIMARY KEY,
    MaCuaHang INT NOT NULL CONSTRAINT FK_KhungGio_CuaHang REFERENCES dbo.CuaHang(MaCuaHang),
    Thu TINYINT NOT NULL,
    GioBatDau TIME(0) NOT NULL,
    GioKetThuc TIME(0) NOT NULL,
    SucChua INT NOT NULL CONSTRAINT DF_KhungGio_SucChua DEFAULT (10),
    TrangThai VARCHAR(20) NOT NULL CONSTRAINT DF_KhungGio_TrangThai DEFAULT ('ACTIVE'),
    CONSTRAINT CK_KhungGio_Gio CHECK (GioKetThuc > GioBatDau),
    CONSTRAINT CK_KhungGio_Thu CHECK (Thu BETWEEN 1 AND 7),
    CONSTRAINT CK_KhungGio_SucChua CHECK (SucChua > 0),
    CONSTRAINT CK_KhungGio_TrangThai CHECK (TrangThai IN ('ACTIVE', 'INACTIVE'))
);
GO

IF OBJECT_ID('dbo.DatChoKhungGio', 'U') IS NULL
CREATE TABLE dbo.DatChoKhungGio (
    MaKhungGio INT NOT NULL CONSTRAINT FK_DatCho_KhungGio REFERENCES dbo.KhungGioNhanHang(MaKhungGio),
    NgayNhan DATE NOT NULL,
    SoChoDaDat INT NOT NULL CONSTRAINT DF_DatCho_So DEFAULT (0),
    CONSTRAINT PK_DatChoKhungGio PRIMARY KEY (MaKhungGio, NgayNhan),
    CONSTRAINT CK_DatCho_So CHECK (SoChoDaDat >= 0)
);
GO

IF COL_LENGTH('dbo.DonTuDenCuaHang', 'MaKhungGio') IS NULL
    ALTER TABLE dbo.DonTuDenCuaHang ADD MaKhungGio INT NULL CONSTRAINT FK_DonTuDen_KhungGio REFERENCES dbo.KhungGioNhanHang(MaKhungGio);
GO
IF COL_LENGTH('dbo.DonTuDenCuaHang', 'NgayNhan') IS NULL
    ALTER TABLE dbo.DonTuDenCuaHang ADD NgayNhan DATE NULL;
