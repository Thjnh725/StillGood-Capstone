-- Ví StillGood của người mua: số dư + sổ cái giao dịch, thanh toán bằng ví, hoàn tiền khiếu nại vào ví.
-- Additive and re-runnable. Run on the existing database BEFORE deploying the API build that contains this change.
-- Existing refunds keep working: HoanTien.HinhThucHoan defaults to 'BANK' (the manual bank-transfer flow they were created in);
-- only refunds created after this change are 'WALLET'. Not supported yet: bank linking, top-up, withdrawal.
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------- ViNguoiMua: cached balance (always the sum of SoCaiViNguoiMua) ---------- */
IF OBJECT_ID('dbo.ViNguoiMua') IS NULL
BEGIN
    CREATE TABLE dbo.ViNguoiMua (
        MaNguoiMua INT NOT NULL CONSTRAINT PK_ViNguoiMua PRIMARY KEY,
        SoDu DECIMAL(18,2) NOT NULL CONSTRAINT DF_ViNguoiMua_SoDu DEFAULT (0),
        CapNhatLuc DATETIME2(0) NOT NULL CONSTRAINT DF_ViNguoiMua_CapNhatLuc DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT FK_ViNguoiMua_NguoiMua FOREIGN KEY (MaNguoiMua) REFERENCES dbo.NguoiMua(MaNguoiMua),
        -- The balance can never go negative, whatever the application does.
        CONSTRAINT CK_ViNguoiMua_SoDu CHECK (SoDu >= 0)
    );
END;
GO

/* ---------- SoCaiViNguoiMua: append-only ledger ---------- */
IF OBJECT_ID('dbo.SoCaiViNguoiMua') IS NULL
BEGIN
    CREATE TABLE dbo.SoCaiViNguoiMua (
        MaButToan BIGINT IDENTITY(1,1) CONSTRAINT PK_SoCaiViNguoiMua PRIMARY KEY,
        MaNguoiMua INT NOT NULL,
        LoaiBut VARCHAR(30) NOT NULL,
        -- Positive = money into the wallet, negative = money out.
        SoTien DECIMAL(18,2) NOT NULL,
        SoDuSau DECIMAL(18,2) NOT NULL,
        MaDonHang INT NULL,
        MaNhomDonHang UNIQUEIDENTIFIER NULL,
        MaHoanTien BIGINT NULL,
        MaKhieuNai INT NULL,
        GhiChu NVARCHAR(500) NULL,
        ThoiGian DATETIME2(0) NOT NULL CONSTRAINT DF_SoCaiViNguoiMua_ThoiGian DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT FK_SoCaiViNguoiMua_Vi FOREIGN KEY (MaNguoiMua) REFERENCES dbo.ViNguoiMua(MaNguoiMua),
        CONSTRAINT FK_SoCaiViNguoiMua_DonHang FOREIGN KEY (MaDonHang) REFERENCES dbo.DonHang(MaDonHang),
        CONSTRAINT FK_SoCaiViNguoiMua_HoanTien FOREIGN KEY (MaHoanTien) REFERENCES dbo.HoanTien(MaHoanTien),
        CONSTRAINT FK_SoCaiViNguoiMua_KhieuNai FOREIGN KEY (MaKhieuNai) REFERENCES dbo.KhieuNai(MaKhieuNai),
        CONSTRAINT CK_SoCaiViNguoiMua_Loai CHECK (LoaiBut IN ('HOAN_TIEN_KHIEU_NAI','THANH_TOAN_DON_HANG')),
        CONSTRAINT CK_SoCaiViNguoiMua_SoTien CHECK (SoTien <> 0 AND SoDuSau >= 0),
        -- A refund credits a wallet once; a checkout debits it once. A replayed request cannot book twice.
        CONSTRAINT CK_SoCaiViNguoiMua_Chieu CHECK ((LoaiBut = 'HOAN_TIEN_KHIEU_NAI' AND SoTien > 0) OR (LoaiBut = 'THANH_TOAN_DON_HANG' AND SoTien < 0))
    );
END;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiViNguoiMua_HoanTien' AND object_id = OBJECT_ID('dbo.SoCaiViNguoiMua'))
    CREATE UNIQUE INDEX UX_SoCaiViNguoiMua_HoanTien ON dbo.SoCaiViNguoiMua(MaHoanTien, LoaiBut) WHERE MaHoanTien IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_SoCaiViNguoiMua_NhomDonHang' AND object_id = OBJECT_ID('dbo.SoCaiViNguoiMua'))
    CREATE UNIQUE INDEX UX_SoCaiViNguoiMua_NhomDonHang ON dbo.SoCaiViNguoiMua(MaNhomDonHang, LoaiBut) WHERE MaNhomDonHang IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_SoCaiViNguoiMua_NguoiMua_ThoiGian' AND object_id = OBJECT_ID('dbo.SoCaiViNguoiMua'))
    CREATE INDEX IX_SoCaiViNguoiMua_NguoiMua_ThoiGian ON dbo.SoCaiViNguoiMua(MaNguoiMua, MaButToan DESC);
GO

/* ---------- HoanTien: where the money goes ---------- */
IF COL_LENGTH('dbo.HoanTien', 'HinhThucHoan') IS NULL
    ALTER TABLE dbo.HoanTien ADD HinhThucHoan VARCHAR(10) NOT NULL CONSTRAINT DF_HoanTien_HinhThucHoan DEFAULT ('BANK');
GO
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_HoanTien_HinhThucHoan' AND parent_object_id = OBJECT_ID('dbo.HoanTien'))
    ALTER TABLE dbo.HoanTien ADD CONSTRAINT CK_HoanTien_HinhThucHoan CHECK (HinhThucHoan IN ('BANK','WALLET'));
GO

/* ---------- GiaoDichThanhToan: a new payment method ---------- */
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_GDTT_PhuongThuc' AND parent_object_id = OBJECT_ID('dbo.GiaoDichThanhToan'))
    ALTER TABLE dbo.GiaoDichThanhToan DROP CONSTRAINT CK_GDTT_PhuongThuc;
ALTER TABLE dbo.GiaoDichThanhToan ADD CONSTRAINT CK_GDTT_PhuongThuc CHECK (PhuongThuc IN ('MOMO','CASH','BANK_TRANSFER','WALLET'));
GO
