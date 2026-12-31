namespace StillGood.Api.V2.Services.Interfaces;

// What a successful Reserve hands back to checkout: the voucher, who funds it,
// and how much of the discount falls on each store.
public sealed record VoucherReservation(int MaKhuyenMai, string Ma, string NguonTaiTro, decimal TyLeNguoiBanChiu, Dictionary<int, decimal> PerStore, HashSet<int>? EligibleLotIds = null);

// Khuyến mãi — mã giảm giá cấp sàn (Admin tạo, PhamVi=SAN, áp dụng mọi cửa
// hàng, sàn tài trợ) và cấp cửa hàng (Seller tạo cho store của mình, PhamVi=
// CUA_HANG, cửa hàng tài trợ). One checkout can apply one shop code per store
// plus one platform code.
//
// Usage lifecycle (a "lượt" is one checkout, not one order line):
//   Reserve  -> SuDungKhuyenMai RESERVED, KhuyenMai.SoLuongDangGiu++ (atomic)
//   Commit   -> USED     (COD: right after the order is created; MoMo: on a paid IPN)
//   Release  -> RELEASED (payment failed/expired, or the order was cancelled)
// Capacity is SoLuongDaDung + SoLuongDangGiu <= SoLuong, enforced by a single
// conditional UPDATE so two buyers racing for the last slot cannot both win.
public interface IVoucherService
{
    Task<object> Mine(RequestActor actor, CancellationToken ct);
    Task<KhuyenMai> Create(RequestActor actor, VoucherRequest r, CancellationToken ct);
    Task<KhuyenMai> Update(RequestActor actor, int id, VoucherRequest r, CancellationToken ct);
    // Pause/resume without touching anything else, allowed at any time.
    Task<KhuyenMai> SetStatus(RequestActor actor, int id, string trangThai, CancellationToken ct);

    // Buyer-facing: vouchers currently usable against maLoList (their own
    // cart's selected lots), each flagged whether the cart already meets
    // DonToiThieu.
    Task<object> Available(RequestActor actor, List<int> maLoList, CancellationToken ct);

    // Buyer-facing: validates one code against maLoList without reserving
    // anything, for the checkout page to show a live discount preview.
    Task<VoucherPreviewResponse> Preview(RequestActor actor, VoucherPreviewRequest r, CancellationToken ct);

    // Buyer-facing: the same stacking checkout will do (shop codes, then a platform code on the remainder),
    // with every discount broken down by who funds it. Reserves nothing.
    Task<VoucherStackPreviewResponse> PreviewStack(RequestActor actor, VoucherStackPreviewRequest r, CancellationToken ct);

    // Called by OrderService.Checkout inside its own transaction, before any
    // DonHang row is created (the discount must be known to set TongTien at
    // creation time). `lines` carry the value still payable on each line, so a
    // platform code is evaluated after the shop code has already been applied.
    // platformOnly restricts the code to PhamVi=SAN. Returns null if the code is
    // null/blank; throws ApiException on an invalid code or no capacity left.
    Task<VoucherReservation?> Reserve(int buyerId, string? maKhuyenMai, List<(int MaLo, int MaCuaHang, decimal ThanhTien)> lines, CancellationToken ct, int? onlyStore = null, bool platformOnly = false);

    // Free-shipping code (LoaiUuDai = FREESHIP, platform funded). `fees` is the shipping fee per delivered store computed
    // by the server; the reservation's PerStore is how much of each store's fee the code covers. The code is judged on
    // the goods still payable in `lines`. Null if the code is blank; throws ApiException if it is not usable.
    Task<VoucherReservation?> ReserveShipping(int buyerId, string? maKhuyenMai, List<(int MaLo, int MaCuaHang, decimal ThanhTien)> lines, IReadOnlyDictionary<int, decimal> fees, CancellationToken ct);

    // Stages the per-order allocation row (RESERVED); the caller's SaveChanges persists it. soTienGiamPhiVanChuyen
    // is the part of the shipping fee a free-shipping code covered on this order (separate from the goods discount).
    void RecordUsage(int maKhuyenMai, int buyerId, int maDonHang, Guid maNhomDonHang, decimal soTienGiamNguoiBan, decimal soTienGiamSan, decimal soTienGiamPhiVanChuyen = 0);

    // RESERVED -> USED for a whole checkout group. Idempotent.
    Task CommitGroup(Guid maNhomDonHang, CancellationToken ct);

    // RESERVED/USED -> RELEASED for one order, returning the voucher slot once
    // the last active order of that checkout (for that voucher) is released. Idempotent.
    Task ReleaseOrder(int maDonHang, CancellationToken ct);
}
