/* =====================================================================
   cleanup_promo_e2e.sql — removes ONLY the data created by promo-e2e.mjs (and, optionally, the UI-review
   fixtures). Local / staging use. NEVER run against production.

   SAFE BY DEFAULT: with @Apply = 0 (the default) the script performs every delete inside a transaction,
   prints what it removed, and then ROLLS BACK, so nothing changes. That also proves the FK order is right.
   Set @Apply = 1 to keep the changes (COMMIT).

       sqlcmd -S localhost -d StillGoodLocal -E -C -I -b -i cleanup_promo_e2e.sql      -- preview (no change)
   To keep the deletion, edit the line  DECLARE @Apply BIT = 0;  to  = 1  below, and run it again.

   What counts as "E2E data" (nothing else is ever touched):
     buyers    NguoiMua.TaiKhoan LIKE 'e2e%'   (promo-e2e.mjs registers e2e<run><tag><n>)
     vouchers  KhuyenMai.Ma      LIKE 'E2E%'
     lots      LoSanPham.MaLoCuaNguoiBan = 'E2E-PROMO'  (the fixed-price lot the suite clones)
     orders    every order of those buyers, plus every order that contains that lot
   With @IncludeUiReview = 1 the fixtures of the UI review are included too:
     buyers 'uireview' and 'uifull%', vouchers 'UI%'.

   Tables touched (children first):
     ThongBao, ViPham, LichSuKhieuNai, HinhAnhKhieuNai, SoCaiVi, SoCaiSan, HoanTien, KhieuNai,
     SuDungKhuyenMai, LichSuVanChuyen, DonGiaoTanNoi, DonTuDenCuaHang, LichSuDonHang, ChiTietDonHang,
     DonHang, GiaoDichThanhToan, NhomDonHang, ChiTietGioHang, GioHang, DiaChiNguoiMua, TinNhan,
     CuocTroChuyen, KhuyenMai, CanhBaoHanSuDung, LichSuGia, XuLyHangHetHan, LoSanPham, NguoiMua
   Tables whose COUNTERS are corrected so shared demo data stays consistent:
     ViCuaHang (seller wallet balance: the ledger lines being deleted are reversed first)
     DatChoKhungGio (pickup slot bookings held by the deleted orders)
     KhuyenMai (usage counters of any NON-E2E voucher that an E2E order used)
   ===================================================================== */
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

DECLARE @Apply BIT = 0;            -- 0 = preview then ROLLBACK (default); change to 1 to COMMIT the deletion
DECLARE @IncludeUiReview BIT = 0;  -- 1 = also remove the UI-review fixtures (uireview, uifull*, vouchers UI*)

-- ------------------------------------------------------------ 1. what is selected (preview)
IF OBJECT_ID('tempdb..#buyers') IS NOT NULL DROP TABLE #buyers;
IF OBJECT_ID('tempdb..#vouchers') IS NOT NULL DROP TABLE #vouchers;
IF OBJECT_ID('tempdb..#lots') IS NOT NULL DROP TABLE #lots;
IF OBJECT_ID('tempdb..#orders') IS NOT NULL DROP TABLE #orders;
IF OBJECT_ID('tempdb..#lines') IS NOT NULL DROP TABLE #lines;
IF OBJECT_ID('tempdb..#groups') IS NOT NULL DROP TABLE #groups;
IF OBJECT_ID('tempdb..#payments') IS NOT NULL DROP TABLE #payments;
IF OBJECT_ID('tempdb..#complaints') IS NOT NULL DROP TABLE #complaints;
IF OBJECT_ID('tempdb..#refunds') IS NOT NULL DROP TABLE #refunds;

SELECT MaNguoiMua INTO #buyers FROM dbo.NguoiMua
WHERE TaiKhoan LIKE 'e2e%' OR (@IncludeUiReview = 1 AND (TaiKhoan = 'uireview' OR TaiKhoan LIKE 'uifull%'));
SELECT MaKhuyenMai INTO #vouchers FROM dbo.KhuyenMai
WHERE Ma LIKE 'E2E%' OR (@IncludeUiReview = 1 AND Ma LIKE 'UI%');
SELECT MaLo INTO #lots FROM dbo.LoSanPham WHERE MaLoCuaNguoiBan = 'E2E-PROMO';
SELECT DISTINCT o.MaDonHang, o.MaCuaHang, o.MaNhomDonHang, o.TrangThaiDonHang, o.LoaiNhanHang INTO #orders
FROM dbo.DonHang o
WHERE o.MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers)
   OR o.MaDonHang IN (SELECT c.MaDonHang FROM dbo.ChiTietDonHang c WHERE c.MaLo IN (SELECT MaLo FROM #lots));

-- Guard: an order of a REAL buyer that contains the E2E lot would be deleted with it. Refuse to continue.
IF EXISTS (SELECT 1 FROM #orders x JOIN dbo.DonHang o ON o.MaDonHang = x.MaDonHang WHERE o.MaNguoiMua NOT IN (SELECT MaNguoiMua FROM #buyers))
BEGIN
    RAISERROR('ABORT: an order of a non-E2E buyer references an E2E lot. Nothing was changed.', 16, 1);
    RETURN;
END
-- Guard: the group of an E2E order must contain only E2E orders.
IF EXISTS (SELECT 1 FROM dbo.DonHang o WHERE o.MaNhomDonHang IN (SELECT MaNhomDonHang FROM #orders) AND o.MaDonHang NOT IN (SELECT MaDonHang FROM #orders))
BEGIN
    RAISERROR('ABORT: a checkout group mixes E2E and non-E2E orders. Nothing was changed.', 16, 1);
    RETURN;
END

SELECT c.MaChiTietDonHang INTO #lines FROM dbo.ChiTietDonHang c WHERE c.MaDonHang IN (SELECT MaDonHang FROM #orders);
SELECT DISTINCT MaNhomDonHang INTO #groups FROM #orders;
SELECT MaGiaoDich INTO #payments FROM dbo.GiaoDichThanhToan WHERE MaNhomDonHang IN (SELECT MaNhomDonHang FROM #groups);
SELECT MaKhieuNai INTO #complaints FROM dbo.KhieuNai
WHERE MaChiTietDonHang IN (SELECT MaChiTietDonHang FROM #lines) OR MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers);
SELECT MaHoanTien INTO #refunds FROM dbo.HoanTien
WHERE MaGiaoDich IN (SELECT MaGiaoDich FROM #payments) OR MaKhieuNai IN (SELECT MaKhieuNai FROM #complaints)
   OR MaChiTietDonHang IN (SELECT MaChiTietDonHang FROM #lines);

SELECT 'selected' AS step,
       (SELECT COUNT(*) FROM #buyers) AS buyers, (SELECT COUNT(*) FROM #vouchers) AS vouchers, (SELECT COUNT(*) FROM #lots) AS lots,
       (SELECT COUNT(*) FROM #orders) AS orders, (SELECT COUNT(*) FROM #lines) AS order_lines, (SELECT COUNT(*) FROM #complaints) AS complaints,
       (SELECT COUNT(*) FROM #refunds) AS refunds,
       (SELECT COUNT(*) FROM dbo.SoCaiVi WHERE MaDonHang IN (SELECT MaDonHang FROM #orders) OR MaHoanTien IN (SELECT MaHoanTien FROM #refunds)) AS seller_ledger_lines,
       (SELECT COUNT(*) FROM dbo.SoCaiSan WHERE MaDonHang IN (SELECT MaDonHang FROM #orders) OR MaHoanTien IN (SELECT MaHoanTien FROM #refunds) OR MaKhuyenMai IN (SELECT MaKhuyenMai FROM #vouchers)) AS platform_ledger_lines;
SELECT 'mode' AS step, CASE WHEN @Apply = 1 THEN 'APPLY (will COMMIT)' ELSE 'PREVIEW (will ROLLBACK)' END AS what_happens;

-- ------------------------------------------------------------ 2. delete, children first, in ONE transaction
BEGIN TRANSACTION;

-- 2a. keep shared counters/balances consistent BEFORE the rows that justify them disappear
-- seller wallet: undo what the deleted ledger lines did. Non-GIAI_PHONG lines moved SoDuTamGiu by SoTien; a
-- GIAI_PHONG line (SoTien = +net) moved net from held to available.
;WITH l AS (
    SELECT MaCuaHang,
           SUM(CASE WHEN LoaiBut <> 'GIAI_PHONG' THEN SoTien ELSE 0 END) AS held,
           SUM(CASE WHEN LoaiBut = 'GIAI_PHONG' THEN SoTien ELSE 0 END) AS released
    FROM dbo.SoCaiVi
    WHERE MaDonHang IN (SELECT MaDonHang FROM #orders) OR MaHoanTien IN (SELECT MaHoanTien FROM #refunds)
    GROUP BY MaCuaHang)
UPDATE w SET SoDuTamGiu = w.SoDuTamGiu - l.held + l.released, SoDuKhaDung = w.SoDuKhaDung - l.released, CapNhatLuc = SYSUTCDATETIME()
FROM dbo.ViCuaHang w JOIN l ON l.MaCuaHang = w.MaCuaHang;

-- pickup slot bookings held by non-cancelled pickup orders
;WITH b AS (
    SELECT t.MaKhungGio, t.NgayNhan, COUNT(*) AS n
    FROM dbo.DonTuDenCuaHang t JOIN #orders o ON o.MaDonHang = t.MaDonHang
    WHERE o.TrangThaiDonHang <> 'CANCELLED' AND t.MaKhungGio IS NOT NULL AND t.NgayNhan IS NOT NULL
    GROUP BY t.MaKhungGio, t.NgayNhan)
UPDATE d SET SoChoDaDat = CASE WHEN d.SoChoDaDat - b.n < 0 THEN 0 ELSE d.SoChoDaDat - b.n END
FROM dbo.DatChoKhungGio d JOIN b ON b.MaKhungGio = d.MaKhungGio AND b.NgayNhan = d.NgayNhan;

-- usage counters of a voucher that is NOT being deleted but was used by a deleted order
;WITH u AS (
    SELECT s.MaKhuyenMai,
           COUNT(DISTINCT CASE WHEN s.TrangThai = 'USED' THEN s.MaNhomDonHang END) AS used,
           COUNT(DISTINCT CASE WHEN s.TrangThai = 'RESERVED' THEN s.MaNhomDonHang END) AS held
    FROM dbo.SuDungKhuyenMai s
    WHERE s.MaDonHang IN (SELECT MaDonHang FROM #orders) AND s.MaKhuyenMai NOT IN (SELECT MaKhuyenMai FROM #vouchers)
    GROUP BY s.MaKhuyenMai)
UPDATE k SET SoLuongDaDung = CASE WHEN k.SoLuongDaDung - u.used < 0 THEN 0 ELSE k.SoLuongDaDung - u.used END,
             SoLuongDangGiu = CASE WHEN k.SoLuongDangGiu - u.held < 0 THEN 0 ELSE k.SoLuongDangGiu - u.held END
FROM dbo.KhuyenMai k JOIN u ON u.MaKhuyenMai = k.MaKhuyenMai;

-- 2b. notifications about E2E orders / for E2E buyers
DELETE t FROM dbo.ThongBao t
WHERE (t.VaiTroNhan = 'BUYER' AND t.MaNguoiNhan IN (SELECT MaNguoiMua FROM #buyers))
   OR EXISTS (SELECT 1 FROM #orders o WHERE t.DuLieu LIKE '%"maDonHang":' + CAST(o.MaDonHang AS VARCHAR(20)) + ',%'
                                         OR t.DuLieu LIKE '%"maDonHang":' + CAST(o.MaDonHang AS VARCHAR(20)) + '}%');
DECLARE @n_notifications INT = @@ROWCOUNT;

-- 2c. complaints, refunds and the ledgers
DELETE FROM dbo.ViPham WHERE MaKhieuNai IN (SELECT MaKhieuNai FROM #complaints);
DELETE FROM dbo.LichSuKhieuNai WHERE MaKhieuNai IN (SELECT MaKhieuNai FROM #complaints);
DELETE FROM dbo.HinhAnhKhieuNai WHERE MaKhieuNai IN (SELECT MaKhieuNai FROM #complaints);
DELETE FROM dbo.SoCaiVi WHERE MaDonHang IN (SELECT MaDonHang FROM #orders) OR MaHoanTien IN (SELECT MaHoanTien FROM #refunds);
DECLARE @n_seller_ledger INT = @@ROWCOUNT;
DELETE FROM dbo.SoCaiSan WHERE MaDonHang IN (SELECT MaDonHang FROM #orders) OR MaHoanTien IN (SELECT MaHoanTien FROM #refunds) OR MaKhuyenMai IN (SELECT MaKhuyenMai FROM #vouchers);
DECLARE @n_platform_ledger INT = @@ROWCOUNT;
DELETE FROM dbo.HoanTien WHERE MaHoanTien IN (SELECT MaHoanTien FROM #refunds);
DELETE FROM dbo.KhieuNai WHERE MaKhieuNai IN (SELECT MaKhieuNai FROM #complaints);

-- 2d. reviews on E2E order lines (normally none)
DELETE FROM dbo.BaoCaoDanhGia WHERE MaDanhGia IN (SELECT MaDanhGia FROM dbo.DanhGiaSanPham WHERE MaChiTietDonHang IN (SELECT MaChiTietDonHang FROM #lines));
DELETE FROM dbo.HinhAnhDanhGia WHERE MaDanhGia IN (SELECT MaDanhGia FROM dbo.DanhGiaSanPham WHERE MaChiTietDonHang IN (SELECT MaChiTietDonHang FROM #lines));
DELETE FROM dbo.DanhGiaSanPham WHERE MaChiTietDonHang IN (SELECT MaChiTietDonHang FROM #lines);

-- 2e. the orders themselves
DELETE FROM dbo.SuDungKhuyenMai WHERE MaDonHang IN (SELECT MaDonHang FROM #orders) OR MaKhuyenMai IN (SELECT MaKhuyenMai FROM #vouchers) OR MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers);
DELETE FROM dbo.LichSuVanChuyen WHERE MaDonHang IN (SELECT MaDonHang FROM #orders);
DELETE FROM dbo.DonGiaoTanNoi WHERE MaDonHang IN (SELECT MaDonHang FROM #orders);
DELETE FROM dbo.DonTuDenCuaHang WHERE MaDonHang IN (SELECT MaDonHang FROM #orders);
DELETE FROM dbo.LichSuDonHang WHERE MaDonHang IN (SELECT MaDonHang FROM #orders);
DELETE FROM dbo.ChiTietDonHang WHERE MaDonHang IN (SELECT MaDonHang FROM #orders);
DELETE FROM dbo.DonHang WHERE MaDonHang IN (SELECT MaDonHang FROM #orders);
DECLARE @n_orders INT = @@ROWCOUNT;
DELETE FROM dbo.GiaoDichThanhToan WHERE MaGiaoDich IN (SELECT MaGiaoDich FROM #payments);
DELETE FROM dbo.NhomDonHang WHERE MaNhomDonHang IN (SELECT MaNhomDonHang FROM #groups);

-- 2f. E2E buyers and what hangs off them
DELETE FROM dbo.ChiTietGioHang WHERE MaGioHang IN (SELECT MaGioHang FROM dbo.GioHang WHERE MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers))
                                  OR MaLo IN (SELECT MaLo FROM #lots);
DELETE FROM dbo.GioHang WHERE MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers);
DELETE FROM dbo.DiaChiNguoiMua WHERE MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers);
DELETE FROM dbo.TinNhan WHERE MaCuocTroChuyen IN (SELECT MaCuocTroChuyen FROM dbo.CuocTroChuyen WHERE MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers));
DELETE FROM dbo.CuocTroChuyen WHERE MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers);

-- 2g. vouchers, then the E2E lot
DELETE FROM dbo.KhuyenMai WHERE MaKhuyenMai IN (SELECT MaKhuyenMai FROM #vouchers);
DECLARE @n_vouchers INT = @@ROWCOUNT;
DELETE FROM dbo.CanhBaoHanSuDung WHERE MaLo IN (SELECT MaLo FROM #lots);
DELETE FROM dbo.LichSuGia WHERE MaLo IN (SELECT MaLo FROM #lots);
DELETE FROM dbo.XuLyHangHetHan WHERE MaLo IN (SELECT MaLo FROM #lots);
DELETE FROM dbo.LoSanPham WHERE MaLo IN (SELECT MaLo FROM #lots);
DECLARE @n_lots INT = @@ROWCOUNT;
DELETE FROM dbo.NguoiMua WHERE MaNguoiMua IN (SELECT MaNguoiMua FROM #buyers);
DECLARE @n_buyers INT = @@ROWCOUNT;

-- ------------------------------------------------------------ 3. report, then COMMIT or ROLLBACK
SELECT 'deleted' AS step, @n_buyers AS buyers, @n_vouchers AS vouchers, @n_lots AS lots, @n_orders AS orders,
       @n_seller_ledger AS seller_ledger_lines, @n_platform_ledger AS platform_ledger_lines, @n_notifications AS notifications;
-- sanity: nothing E2E-looking may remain (only meaningful when applying)
SELECT 'left_over' AS step,
       (SELECT COUNT(*) FROM dbo.NguoiMua WHERE TaiKhoan LIKE 'e2e%') AS e2e_buyers,
       (SELECT COUNT(*) FROM dbo.KhuyenMai WHERE Ma LIKE 'E2E%') AS e2e_vouchers,
       (SELECT COUNT(*) FROM dbo.LoSanPham WHERE MaLoCuaNguoiBan = 'E2E-PROMO') AS e2e_lots;

IF @Apply = 1
BEGIN
    COMMIT TRANSACTION;
    PRINT 'APPLIED: E2E data removed.';
END
ELSE
BEGIN
    ROLLBACK TRANSACTION;
    PRINT 'PREVIEW ONLY: everything above was rolled back, no data changed. Set @Apply = 1 at the top and re-run to keep the deletion.';
END
