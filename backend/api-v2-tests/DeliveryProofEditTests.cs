using System.Reflection;
using StillGood.Api.V2.Models;
using StillGood.Api.V2.Security;
using StillGood.Api.V2.Services.Implementations;

internal static class DeliveryProofEditTests
{
    public static void Run()
    {
        var method = typeof(DeliveryProofService).GetMethod("CanRemove", BindingFlags.Static | BindingFlags.NonPublic)!;
        var actor = new RequestActor(7, "Shipper");
        var shipment = new DonGiaoTanNoi { MaDonHang = 1, MaShipper = 7, PhienBanQuyTrinh = 2, TrangThaiVanChuyen = "OUT_FOR_DELIVERY" };
        var attempt = new LanGiaoHang { MaLanGiao = 10, MaDonHang = 1, KetQua = "IN_PROGRESS" };
        var proof = new BangChungGiaoHang { MaDonHang = 1, MaLanGiao = 10, MaShipper = 7 };
        bool Allowed(RequestActor? who = null) => (bool)method.Invoke(null, [who ?? actor, shipment, attempt, proof])!;
        void Check(bool ok, string label) { if (!ok) throw new Exception(label); Console.WriteLine("PASS " + label); }
        Check(Allowed(), "assigned shipper can remove a mistaken proof before completion");
        Check(!Allowed(new RequestActor(8, "Shipper")) && !Allowed(new RequestActor(7, "Buyer")), "other shippers and buyers cannot remove proof");
        foreach (var status in new[] { "DELIVERED", "DELIVERY_FAILED", "RETURNING", "CANCELLED" }) {
            shipment.TrangThaiVanChuyen = status;
            Check(!Allowed(), "proof immutable in shipment status " + status);
        }
        shipment.TrangThaiVanChuyen = "OUT_FOR_DELIVERY";
        attempt.KetQua = "SUCCESS"; Check(!Allowed(), "completed attempt proof is immutable");
        attempt.KetQua = "IN_PROGRESS";
        proof.MaLanGiao = 9; Check(!Allowed(), "earlier attempt cannot be edited"); proof.MaLanGiao = 10;
        proof.MaDonHang = 2; Check(!Allowed(), "another order proof cannot be edited"); proof.MaDonHang = 1;
        proof.MaShipper = 8; Check(!Allowed(), "another shipper proof cannot be edited");
    }
}
