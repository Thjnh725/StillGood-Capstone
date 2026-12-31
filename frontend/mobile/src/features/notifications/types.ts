export type NotificationItem = {
  id: number;
  loai: string;
  tieuDe: string;
  noiDung: string;
  duLieu?: Record<string, unknown>;
  daDoc: boolean;
  thoiGianTao: string;
};

export type NotificationListResponse = {
  unread: number;
  items: {
    maThongBao: number;
    vaiTroNhan: string;
    maNguoiNhan: number;
    loai: string;
    tieuDe: string;
    noiDung: string;
    duLieu: string | null;
    daDoc: boolean;
    thoiGianTao: string;
  }[];
};

