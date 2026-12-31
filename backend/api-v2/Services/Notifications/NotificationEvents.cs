using System.Globalization;
using System.Text.Json.Nodes;
namespace StillGood.Api.V2.Services.Notifications;

public static class NotificationEvents
{
    public const string DonHangMoi = "DON_HANG_MOI";
    public const string DonSanSangGiao = "DON_SAN_SANG_GIAO";
    public const string KhuyenMaiMoi = "KHUYEN_MAI_MOI";
    public const string KhieuNaiDaTiepNhan = "KHIEU_NAI_DA_TIEP_NHAN";
    public const string KhieuNaiDangXemXet = "KHIEU_NAI_DANG_XEM_XET";
    public const string HoanTienCapNhat = "HOAN_TIEN_CAP_NHAT";
    public const string DonBiHuyBoiKhach = "DON_BI_HUY_BOI_KHACH";
    public const string DonDaXacNhan = "DON_DA_XAC_NHAN";
    public const string DonDangChuanBi = "DON_DANG_CHUAN_BI";
    public const string DonDangGiao = "DON_DANG_GIAO";
    public const string DonSanSangNhan = "DON_SAN_SANG_NHAN";
    public const string DonGiaoThanhCong = "DON_GIAO_THANH_CONG";
    public const string DonGiaoThatBai = "DON_GIAO_THAT_BAI";
    public const string DonBiHuy = "DON_BI_HUY";
    public const string NhacNhanHang = "NHAC_NHAN_HANG";
    public const string DonHetHanCanXuLy = "DON_HET_HAN_CAN_XU_LY";
    // Shipper workflow
    public const string ShipperNhanDon = "SHIPPER_NHAN_DON";          // seller: a shipper accepted the pickup
    public const string DonSapGiao = "DON_SAP_GIAO";                  // buyer: out for delivery now
    public const string DonDaGiaoChoKhach = "DON_DA_GIAO_CHO_KHACH";  // seller: delivered, order completed
    public const string DonGiaoLai = "DON_GIAO_LAI";                  // buyer + seller: next attempt scheduled
    public const string DonDangHoan = "DON_DANG_HOAN";                // buyer + seller: coming back to the shop
    public const string HangHoanDenShop = "HANG_HOAN_DEN_SHOP";       // seller: the returned parcel arrived
    public const string DonDaHoanVe = "DON_DA_HOAN_VE";               // buyer: the shop confirmed the return

    public const string KhieuNaiMoi = "KHIEU_NAI_MOI";
    public const string KhieuNaiCanPhanHoi = "KHIEU_NAI_CAN_PHAN_HOI";
    public const string KhieuNaiChoNguoiBan = "KHIEU_NAI_CHO_NGUOI_BAN";
    public const string KhieuNaiNguoiBanPhanHoi = "KHIEU_NAI_NGUOI_BAN_PHAN_HOI";
    public const string KhieuNaiNguoiBanQuaHan = "KHIEU_NAI_NGUOI_BAN_QUA_HAN";
    public const string CuaHangCanhBao = "CUA_HANG_CANH_BAO";
    public const string CuaHangBiTamKhoa = "CUA_HANG_BI_TAM_KHOA";
    public const string KhieuNaiCanBoSung = "KHIEU_NAI_CAN_BO_SUNG";
    public const string KhieuNaiDaChapNhan = "KHIEU_NAI_DA_CHAP_NHAN";
    public const string KhieuNaiBiTuChoi = "KHIEU_NAI_BI_TU_CHOI";
    public const string KhieuNaiDangKhangNghi = "KHIEU_NAI_DANG_KHANG_NGHI";
    public const string KhieuNaiGiuKetQua = "KHIEU_NAI_GIU_KET_QUA";
    public const string KhieuNaiDangGiaiQuyet = "KHIEU_NAI_DANG_GIAI_QUYET";
    public const string KhieuNaiDaHoanTien = "KHIEU_NAI_DA_HOAN_TIEN";
    public const string KhieuNaiDoiHang = "KHIEU_NAI_DOI_HANG";
    public const string KhieuNaiDaGiaiQuyet = "KHIEU_NAI_DA_GIAI_QUYET";
    public const string KhieuNaiDaDong = "KHIEU_NAI_DA_DONG";

    public const string YeuCauDoiHoanMoi = "YEU_CAU_DOI_HOAN_MOI";
    public const string YeuCauNguoiBanDongY = "YEU_CAU_NGUOI_BAN_DONG_Y";
    public const string YeuCauLenKhieuNai = "YEU_CAU_LEN_KHIEU_NAI";
    public const string KhieuNaiDaRut = "KHIEU_NAI_DA_RUT";
    public const string KhieuNaiChuaNhanHangDoi = "KHIEU_NAI_CHUA_NHAN_HANG_DOI";
    public const string KhieuNaiHetHangDoi = "KHIEU_NAI_HET_HANG_DOI";
    public const string KhieuNaiXacMinhHangDoi = "KHIEU_NAI_XAC_MINH_HANG_DOI";
    public const string KhieuNaiCanGiaoHangDoi = "KHIEU_NAI_CAN_GIAO_HANG_DOI";
    public const string KhieuNaiDoiHangQuaHan = "KHIEU_NAI_DOI_HANG_QUA_HAN";
    public const string KhieuNaiNguoiMuaXemXetLai = "KHIEU_NAI_NGUOI_MUA_XEM_XET_LAI";
    public const string HoanTienCanThongTinNganHang = "HOAN_TIEN_CAN_THONG_TIN_NGAN_HANG";

    public const string AmThanhDonMoi = "chuong_don_moi";

    public static (string TieuDe, string NoiDung, string? AmThanh) Build(string loai, JsonObject d)
    {
        var ma = Str(d, "maDonHang");
        var kn = Str(d, "maKhieuNai");
        var ghiChu = Str(d, "ghiChu");
        var han = Str(d, "han");
        return loai switch
        {
            DonSanSangGiao => (
                $"Đơn #{ma} đã sẵn sàng giao",
                "Cửa hàng đã chuẩn bị xong sản phẩm và đang chờ đơn vị vận chuyển lấy hàng.",
                null),
            KhuyenMaiMoi => (
                $"Mã khuyến mãi mới: {Str(d, "ma")}",
                $"{Str(d, "tenChuongTrinh", "Ưu đãi mới trên StillGood")}. Dùng mã {Str(d, "ma")} từ {VnDate(d, "hieuLucTu")} đến {VnDate(d, "hieuLucDen")}. Áp dụng theo điều kiện của chương trình.",
                null),
            KhieuNaiDaTiepNhan => (
                $"Đã tiếp nhận yêu cầu #{kn}",
                "Yêu cầu về sản phẩm của bạn đã được ghi nhận. Bạn sẽ nhận thông báo khi có phản hồi hoặc kết quả xử lý.",
                null),
            KhieuNaiDangXemXet => (
                $"Khiếu nại #{kn} đang được xem xét",
                "Quản trị viên đang xem xét thông tin và bằng chứng của các bên. Bạn sẽ nhận thông báo khi có kết quả.",
                null),
            HoanTienCapNhat => (
                $"Cập nhật hoàn tiền #{Str(d, "maHoanTien")}",
                $"Khoản hoàn {Money(d, "soTien")}: {RefundLabel(Str(d, "trangThai"))}. {ghiChu}",
                null),
            KhieuNaiMoi => (
                $"Có khiếu nại mới #{kn}",
                $"Khách gửi khiếu nại về \"{Str(d, "tenSanPham")}\" (đơn #{ma}). Quản trị viên sẽ xem xét và có thể mời bạn phản hồi.",
                null),
            KhieuNaiCanPhanHoi => (
                $"Khiếu nại #{kn} cần bạn phản hồi",
                $"Vui lòng phản hồi và đính kèm bằng chứng trước {han}. Nếu không phản hồi, quản trị viên sẽ quyết định theo thông tin của khách.",
                null),
            CuaHangCanhBao when Str(d, "nguon") == "ADMIN" => (
                $"Cảnh báo từ quản trị viên: {Str(d, "tenCuaHang")}",
                "Quản trị viên đã áp dụng cảnh báo đối với cửa hàng của bạn. " +
                (string.IsNullOrWhiteSpace(Str(d, "lyDo")) ? "Vui lòng kiểm tra và tuân thủ quy định của sàn." : $"Lý do: {Str(d, "lyDo")}. Vui lòng khắc phục và tuân thủ quy định của sàn."),
                null),
            CuaHangCanhBao => (
                $"Cảnh báo: cửa hàng có {Str(d, "soLan")} khiếu nại được chấp nhận",
                $"Trong {Str(d, "ngay")} ngày qua cửa hàng có {Str(d, "soLan")} khiếu nại bị chấp nhận. Nếu đạt {Str(d, "nguong")} khiếu nại, cửa hàng sẽ bị tạm khóa {Str(d, "soNgayKhoa")} ngày.",
                null),
            CuaHangBiTamKhoa => (
                $"Cửa hàng bị tạm khóa {Str(d, "soNgayKhoa")} ngày",
                $"Do có {Str(d, "soLan")} khiếu nại được chấp nhận trong {Str(d, "ngay")} ngày. Cửa hàng tự mở lại vào {Str(d, "den")}. Trong thời gian khóa, sản phẩm bị ẩn và cửa hàng không nhận đơn mới.",
                null),
            KhieuNaiChoNguoiBan => (
                $"Khiếu nại #{kn} đã được chuyển cho người bán",
                $"Cửa hàng có thời hạn đến {han} để phản hồi. Bạn sẽ nhận thông báo khi có kết quả.",
                null),
            KhieuNaiNguoiBanPhanHoi => (
                $"Người bán đã phản hồi khiếu nại #{kn}",
                Str(d, "quanDiem") == "AGREE"
                    ? "Người bán đồng ý với khiếu nại của bạn. Quản trị viên đang xem xét và sẽ quyết định sớm."
                    : "Người bán không đồng ý với khiếu nại. Quản trị viên sẽ xem bằng chứng của hai bên rồi quyết định; bạn có thể được hỏi thêm.",
                null),
            KhieuNaiNguoiBanQuaHan => (
                $"Người bán không phản hồi khiếu nại #{kn}",
                "Đã hết thời hạn phản hồi. Quản trị viên sẽ quyết định dựa trên thông tin của bạn.",
                null),
            KhieuNaiCanBoSung => (
                $"Khiếu nại #{kn} cần bổ sung bằng chứng",
                $"{ghiChu} Hạn bổ sung: {han}. Quá hạn khiếu nại sẽ tự đóng.",
                null),
            KhieuNaiDaChapNhan => (
                $"Khiếu nại #{kn} đã được chấp nhận",
                string.IsNullOrEmpty(han)
                    ? $"Phương án: {Str(d, "phuongAn")}. {ghiChu}"
                    : $"Phương án: {Str(d, "phuongAn")}. {ghiChu} Bạn có thể kháng nghị một lần trước {han}.",
                null),
            KhieuNaiBiTuChoi => (
                $"Khiếu nại #{kn} đã bị từ chối",
                $"Lý do: {Str(d, "ghiChu", "không nêu lý do")}",
                null),
            KhieuNaiDangKhangNghi => (
                $"Khiếu nại #{kn} đang được xem xét lại",
                "Người bán đã kháng nghị kết quả. Quản trị viên sẽ xem xét lại và thông báo cho bạn.",
                null),
            KhieuNaiGiuKetQua => (
                $"Kháng nghị khiếu nại #{kn} không được chấp nhận",
                $"Kết quả chấp nhận khiếu nại được giữ nguyên. {ghiChu}",
                null),
            KhieuNaiDangGiaiQuyet => (
                $"Khiếu nại #{kn} đang được giải quyết",
                ghiChu,
                null),
            KhieuNaiDaHoanTien => (
                $"Đã hoàn tiền cho khiếu nại #{kn}",
                $"Số tiền {Money(d, "soTien")}. {ghiChu}",
                null),
            KhieuNaiDoiHang => (
                $"Hàng đổi của khiếu nại #{kn} đã được giao",
                $"Vui lòng xác nhận khi bạn đã nhận được hàng. {ghiChu}",
                null),
            KhieuNaiDaGiaiQuyet => (
                $"Khiếu nại #{kn} đã được giải quyết",
                ghiChu,
                null),
            KhieuNaiDaDong => (
                $"Khiếu nại #{kn} đã đóng",
                ghiChu,
                null),
            YeuCauDoiHoanMoi => (
                $"Yêu cầu đổi/hoàn #{kn} cần bạn phản hồi",
                $"Khách yêu cầu {Str(d, "phuongAn")} cho \"{Str(d, "tenSanPham")}\" (đơn #{ma}). Hãy đồng ý hoặc phản đối kèm bằng chứng trước {han}. Quá hạn hoặc phản đối, yêu cầu sẽ chuyển cho quản trị viên xử lý như một khiếu nại.",
                null),
            YeuCauNguoiBanDongY => (
                $"Người bán đã đồng ý yêu cầu #{kn}",
                $"Phương án: {Str(d, "phuongAn")}. {ghiChu}",
                null),
            YeuCauLenKhieuNai => (
                $"Yêu cầu #{kn} đã chuyển thành khiếu nại",
                $"{ghiChu} Quản trị viên sẽ xem bằng chứng của hai bên rồi quyết định.",
                null),
            KhieuNaiDaRut => (
                $"Khách đã rút yêu cầu #{kn}",
                "Bạn không cần xử lý thêm.",
                null),
            KhieuNaiChuaNhanHangDoi => (
                $"Khách báo chưa nhận hàng đổi của #{kn}",
                $"{ghiChu} Quản trị viên sẽ xác minh việc giao hàng.",
                null),
            KhieuNaiHetHangDoi => (
                $"Cửa hàng chưa thể đổi hàng cho #{kn}",
                $"Cửa hàng {Str(d, "lyDo")}. Bạn có thể chuyển sang hoàn tiền vào Ví StillGood hoặc nhờ quản trị viên xem xét. {ghiChu}",
                null),
            KhieuNaiXacMinhHangDoi => (
                $"Kết quả xác minh hàng đổi của #{kn}",
                ghiChu,
                null),
            KhieuNaiCanGiaoHangDoi => (
                $"Hãy giao lại hàng đổi cho #{kn}",
                $"{ghiChu} Giao trước {han}, quá hạn hồ sơ sẽ chuyển cho quản trị viên.",
                null),
            KhieuNaiDoiHangQuaHan => (
                $"Bạn chưa xác nhận hàng đổi của #{kn}",
                "Đã quá 5 ngày kể từ khi cửa hàng báo giao hàng đổi. Nếu đã nhận được, hãy xác nhận; nếu chưa, hãy báo chưa nhận để quản trị viên xác minh.",
                null),
            KhieuNaiNguoiMuaXemXetLai => (
                $"Khách đề nghị xem xét lại khiếu nại #{kn}",
                "Khách không đồng ý với việc khiếu nại bị từ chối. Một quản trị viên sẽ xem xét lại.",
                null),
            HoanTienCanThongTinNganHang => (
                $"Hãy cung cấp thông tin ngân hàng cho khiếu nại #{kn}",
                "Khoản hoàn tiền được quản trị viên chuyển khoản ngoài website. Vào chi tiết hồ sơ để nhập tên ngân hàng, số tài khoản và tên chủ tài khoản. Thông tin chỉ quản trị viên xem được.",
                null),
            DonHangMoi => (
                $"Đơn hàng mới #{ma}",
                $"{Str(d, "tenNguoiNhan")} vừa đặt {Str(d, "soMatHang")} sản phẩm · {Money(d, "tongTien")}",
                AmThanhDonMoi),
            DonBiHuyBoiKhach => (
                $"Khách đã hủy đơn #{ma}",
                $"Lý do: {Str(d, "lyDo", "không nêu lý do")}",
                null),
            DonDaXacNhan => (
                $"Đơn #{ma} đã được xác nhận",
                "Cửa hàng đã xác nhận đơn của bạn.",
                null),
            DonDangChuanBi => (
                $"Đơn #{ma} đang được chuẩn bị",
                "Cửa hàng đang chuẩn bị sản phẩm cho bạn.",
                null),
            DonDangGiao => (
                $"Đơn #{ma} đang được giao",
                "Đơn vị vận chuyển đã nhận hàng và đang giao đến bạn.",
                null),
            DonSanSangNhan => (
                $"Đơn #{ma} đã sẵn sàng nhận",
                "Đơn hàng đã sẵn sàng tại cửa hàng. Vui lòng đến nhận đúng hạn.",
                null),
            DonGiaoThanhCong => (
                $"Đơn #{ma} đã giao thành công",
                "Cảm ơn bạn đã mua hàng tại StillGood.",
                null),
            DonGiaoThatBai => (
                $"Giao đơn #{ma} chưa thành công",
                $"Lý do: {Str(d, "lyDo", "không liên lạc được người nhận")}",
                null),
            NhacNhanHang => (
                $"Sắp đến giờ nhận đơn #{ma}",
                $"Đơn #{ma} nhận lúc {Str(d, "gioNhan")}. Mang theo mã QR khi đến cửa hàng.",
                null),
            DonBiHuy => (
                $"Đơn #{ma} đã bị hủy",
                $"Lý do: {Str(d, "lyDo", "không nêu lý do")}",
                null),
            DonHetHanCanXuLy => (
                $"Đơn #{ma} có sản phẩm đã hết hạn",
                "Đơn đã thanh toán nhưng sản phẩm hết hạn trước khi xử lý xong — cần hoàn tiền thủ công cho khách.",
                null),
            ShipperNhanDon => (
                $"Shipper sẽ đến lấy đơn #{ma}",
                $"{Str(d, "tenShipper", "Một shipper")} đã nhận đơn và sẽ đến cửa hàng lấy hàng.",
                null),
            DonSapGiao => (
                $"Đơn #{ma} đang được giao đến bạn",
                "Shipper đang trên đường giao hàng. Vui lòng giữ điện thoại để nhận cuộc gọi.",
                null),
            DonDaGiaoChoKhach => (
                $"Đơn #{ma} đã giao thành công",
                "Đơn đã hoàn tất. Doanh thu được ghi vào số dư tạm giữ của cửa hàng.",
                null),
            DonGiaoLai => (
                $"Đơn #{ma} sẽ được giao lại",
                $"Lần giao trước chưa thành công ({Str(d, "lyDo", "không rõ lý do")}). Lần giao tiếp theo dự kiến: {Str(d, "hen")}.",
                null),
            DonDangHoan => (
                $"Đơn #{ma} đang được hoàn về cửa hàng",
                $"Giao hàng không thành công ({Str(d, "lyDo", "không rõ lý do")}). Hàng đang được hoàn về cửa hàng.",
                null),
            HangHoanDenShop => (
                $"Hàng hoàn của đơn #{ma} đã về tới cửa hàng",
                "Vui lòng kiểm tra hàng hoàn rồi xác nhận đã nhận hàng.",
                null),
            DonDaHoanVe => (
                $"Đơn #{ma} đã hoàn về cửa hàng",
                "Cửa hàng đã nhận lại hàng. Nếu bạn đã thanh toán trước, yêu cầu hoàn tiền sẽ được xử lý riêng.",
                null),
            _ => throw new ArgumentOutOfRangeException(nameof(loai), loai, "Unknown notification event."),
        };
    }

    private static string Str(JsonObject d, string key, string fallback = "") =>
        d[key]?.ToString() is { Length: > 0 } value ? value : fallback;

    private static string VnDate(JsonObject d, string key) =>
        DateTimeOffset.TryParse(Str(d, key), CultureInfo.InvariantCulture,
            DateTimeStyles.AssumeUniversal, out var date)
            ? date.ToOffset(TimeSpan.FromHours(7)).ToString("dd/MM/yyyy HH:mm", CultureInfo.InvariantCulture) : "";

    private static string RefundLabel(string status) => status switch {
        "PENDING" => "đang chờ xử lý", "PROCESSING" => "đang chuyển tiền",
        "SUCCEEDED" => "đã hoàn tiền thành công", "FAILED" => "hoàn tiền chưa thành công",
        "CANCELLED" => "đã hủy yêu cầu hoàn tiền", "AWAITING_BANK_INFO" => "đang chờ thông tin ngân hàng",
        _ => "đã cập nhật trạng thái",
    };

    private static string Money(JsonObject d, string key) =>
        d[key] is { } node && node.GetValue<decimal>() is var amount
            ? amount.ToString("N0", CultureInfo.GetCultureInfo("vi-VN")) + "đ"
            : "";
}
