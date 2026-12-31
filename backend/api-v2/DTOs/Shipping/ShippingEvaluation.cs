using System.ComponentModel.DataAnnotations;
using StillGood.Api.V2.DTOs.Orders;
namespace StillGood.Api.V2.DTOs.Shipping;

public sealed record ShippingEvaluationRequest(
    [MinLength(1), MaxLength(100)] List<CheckoutItemChoice> Items,
    [MinLength(1), MaxLength(100)] List<CheckoutStoreChoice> Stores,
    [MaxLength(30)] string? MaKhuyenMaiVanChuyen = null,
    [MaxLength(30)] string? MaKhuyenMaiSan = null);
public sealed record FulfillmentReason(string Code, string Message, List<int> MaLoList);
public sealed record FulfillmentOption(int MaCuaHang, string Method, string Status, bool CanSelect,
    List<FulfillmentReason> Reasons, decimal? Fee, decimal? PayableFee, decimal? DistanceKm,
    DateTime? EtaFrom, DateTime? EtaTo, string FeeSource, string EtaSource, bool Recommended = false,
    decimal? TotalPayableShipping = null, bool Enforced = true);
public sealed record ShippingEvaluationResponse(List<FulfillmentOption> Options, DateTime EvaluatedAt,
    DateTime ValidUntil, string Confirmation, string Mode = "ENFORCE",
    Dictionary<int, ShippingFeeResponse>? LegacyQuotes = null);
