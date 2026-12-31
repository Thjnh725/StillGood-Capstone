import {
  AlertCircle,
  BadgePercent,
  BellRing,
  Check,
  ClipboardCheck,
  Link2,
  type LucideIcon,
  PackagePlus,
  PackageCheck,
  PartyPopper,
  Save,
  ShoppingCart,
  Store,
  Tag,
  Truck,
  UserCheck,
  UserPlus,
  Bell,
} from "lucide-react";

export type NoticePreset = {
  title: string;
  icon: LucideIcon;
  tone: "success" | "error";
};

const ERROR_PATTERN = /^(không|lỗi|thất bại)/i;

// Thứ tự quan trọng: quy tắc cụ thể đặt trước quy tắc chung.
const SUCCESS_RULES: [RegExp, Omit<NoticePreset, "tone">][] = [
  [/giỏ hàng/i, { title: "Đã thêm vào giỏ hàng", icon: ShoppingCart }],
  [/^đặt hàng thành công/i, { title: "Đặt hàng thành công", icon: PackageCheck }],
  [/^chào mừng/i, { title: "Đăng nhập thành công", icon: PartyPopper }],
  [/kênh người bán/i, { title: "Đã gửi đăng ký bán hàng", icon: Store }],
  [/^đăng ký thành công/i, { title: "Đăng ký thành công", icon: UserPlus }],
  [/hồ sơ/i, { title: "Đã cập nhật hồ sơ", icon: UserCheck }],
  [/vận đơn/i, { title: "Đã tạo vận đơn", icon: Truck }],
  [/đối soát/i, { title: "Hoàn tất đơn hàng", icon: ClipboardCheck }],
  [/đơn hàng/i, { title: "Cập nhật đơn hàng", icon: PackageCheck }],
  [/cảnh báo hạn/i, { title: "Cảnh báo hạn dùng", icon: BellRing }],
  [/giá tự động/i, { title: "Đã bật giá tự động", icon: BadgePercent }],
  [/giá/i, { title: "Đã cập nhật giá", icon: Tag }],
  [/tạo sản phẩm/i, { title: "Đã tạo sản phẩm", icon: PackagePlus }],
  [/sao chép/i, { title: "Đã sao chép liên kết", icon: Link2 }],
  [/trạng thái mới nhất/i, { title: "Theo dõi đơn hàng", icon: Bell }],
  [/đã lưu/i, { title: "Đã lưu thay đổi", icon: Save }],
];

export function resolveNotice(message: string): NoticePreset {
  if (ERROR_PATTERN.test(message)) {
    const title = /sao chép/i.test(message) ? "Không sao chép được" : "Có lỗi xảy ra";
    return { title, icon: AlertCircle, tone: "error" };
  }
  const rule = SUCCESS_RULES.find(([pattern]) => pattern.test(message));
  return { tone: "success", ...(rule?.[1] ?? { title: "Thành công", icon: Check }) };
}
