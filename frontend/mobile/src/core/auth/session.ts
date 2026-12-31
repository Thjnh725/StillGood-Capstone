/** Phiên đăng nhập, khớp phản hồi của POST /api/auth/login (AuthService.Token). */
export type Role = 'Buyer' | 'Seller' | 'Staff' | 'Admin' | 'Shipper';

export type Session = {
  accessToken: string;
  /** ISO 8601, UTC. */
  expiresAt: string;
  userId: number;
  fullName: string;
  email: string | null;
  role: Role;
  /** Chỉ có ở phiên người bán: PENDING | APPROVED | REJECTED | REQUIRES_UPDATE. */
  trangThaiXetDuyet?: string | null;
  lyDoTuChoi?: string | null;
};

const ROLES: Role[] = ['Buyer', 'Seller', 'Staff', 'Admin', 'Shipper'];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as string[]).includes(value);
}

/** Hết hạn sớm 30 giây để không gửi token sắp chết. */
export function isExpired(session: Pick<Session, 'expiresAt'>, now: number = Date.now()): boolean {
  const at = Date.parse(session.expiresAt);
  return !Number.isFinite(at) || at - 30_000 <= now;
}

/** Chuyển phản hồi login thành Session; ném lỗi nếu thiếu trường bắt buộc. */
export function sessionFromLogin(data: unknown): Session {
  const d = (data ?? {}) as Record<string, unknown>;
  if (
    typeof d.accessToken !== 'string' ||
    typeof d.expiresAt !== 'string' ||
    typeof d.userId !== 'number' ||
    !isRole(d.role)
  ) {
    throw new Error('Phản hồi đăng nhập không hợp lệ.');
  }
  return {
    accessToken: d.accessToken,
    expiresAt: d.expiresAt,
    userId: d.userId,
    fullName: typeof d.fullName === 'string' ? d.fullName : '',
    email: typeof d.email === 'string' ? d.email : null,
    role: d.role,
    trangThaiXetDuyet: typeof d.trangThaiXetDuyet === 'string' ? d.trangThaiXetDuyet : null,
    lyDoTuChoi: typeof d.lyDoTuChoi === 'string' ? d.lyDoTuChoi : null,
  };
}
