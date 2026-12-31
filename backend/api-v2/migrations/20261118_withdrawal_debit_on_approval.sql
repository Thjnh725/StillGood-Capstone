-- Run after deploying the debit-on-approval WalletService and stopping old instances.
-- Restore only legacy pending reservations; leave paid/rejected requests unchanged.
-- Append compensating entries; never rewrite ledger history. Safe to rerun.
SET XACT_ABORT ON;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;
BEGIN TRANSACTION;
DECLARE @stores TABLE (MaCuaHang int PRIMARY KEY);
INSERT @stores SELECT s.MaCuaHang FROM dbo.CuaHang s WITH (UPDLOCK,HOLDLOCK)
WHERE EXISTS (SELECT 1 FROM dbo.RutTien r WHERE r.MaCuaHang=s.MaCuaHang AND r.TrangThai='CHO_DUYET');
DECLARE @restore TABLE (MaRutTien int PRIMARY KEY, MaCuaHang int, SoTien decimal(18,2));
INSERT @restore
SELECT r.MaRutTien,r.MaCuaHang,-SUM(l.SoTien)
FROM dbo.RutTien r WITH (UPDLOCK,HOLDLOCK)
JOIN @stores s ON s.MaCuaHang=r.MaCuaHang
JOIN dbo.SoCaiVi l ON l.MaRutTien=r.MaRutTien AND l.MaCuaHang=r.MaCuaHang AND l.LoaiBut='RUT_TIEN'
WHERE r.TrangThai='CHO_DUYET'
GROUP BY r.MaRutTien,r.MaCuaHang,r.SoTien
HAVING SUM(l.SoTien)<0 AND SUM(l.SoTien)>=-r.SoTien;
IF EXISTS(SELECT 1 FROM @restore r WHERE NOT EXISTS(SELECT 1 FROM dbo.ViCuaHang w WHERE w.MaCuaHang=r.MaCuaHang))
 THROW 51000,'Missing wallet; withdrawal migration aborted',1;
INSERT dbo.SoCaiVi(MaCuaHang,LoaiBut,SoTien,MaRutTien,GhiChu,ThoiGian)
SELECT MaCuaHang,'RUT_TIEN',SoTien,MaRutTien,N'Hoàn khoản giữ của yêu cầu chờ duyệt; chỉ trừ tiền khi xác nhận đã chi',SYSUTCDATETIME() FROM @restore;
UPDATE w SET SoDuKhaDung=w.SoDuKhaDung+r.SoTien,CapNhatLuc=SYSUTCDATETIME()
FROM dbo.ViCuaHang w JOIN (SELECT MaCuaHang,SUM(SoTien) SoTien FROM @restore GROUP BY MaCuaHang) r ON r.MaCuaHang=w.MaCuaHang;
SELECT COUNT(*) AS RestoredRequests,COALESCE(SUM(SoTien),0) AS RestoredAmount FROM @restore;
COMMIT;
