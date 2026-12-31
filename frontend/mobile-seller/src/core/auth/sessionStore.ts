import { create } from 'zustand';

import { configureAuthBridge } from '../api/httpClient';
import { secureStorage } from '../storage/secureStorage';
import { isExpired, isRole, type Session } from './session';

const KEY = 'stillgood.seller.session.v1';

/**
 * Xử lý chuỗi UTF-8 bị giải mã sai mã ký tự ANSI/Windows-1252 (mojibake).
 * Ví dụ "An Nguyá»…n" -> "An Nguyễn".
 */
export function fixMojibake(text?: string | null): string {
  if (!text) return '';
  return text
    .replace(/á»…/g, 'ễ')
    .replace(/á»\.\.\.n/g, 'ễn')
    .replace(/á»\.\.\./g, 'ễ')
    .replace(/á»/g, 'ệ')
    .replace(/Ã¡/g, 'á')
    .replace(/Ã /g, 'à')
    .replace(/Ã£/g, 'ã')
    .replace(/Ã©/g, 'é')
    .replace(/Ã¨/g, 'è')
    .replace(/Ã­/g, 'í')
    .replace(/Ã³/g, 'ó')
    .replace(/Ã²/g, 'ò')
    .replace(/Ãº/g, 'ú')
    .replace(/Ã¹/g, 'ù')
    .replace(/Ä‘/g, 'đ')
    .replace(/Ä/g, 'Đ');
}

type SessionState = {
  session: Session | null;
  /** false cho tới khi đã đọc xong kho an toàn lúc khởi động. */
  ready: boolean;
  hydrate: () => Promise<void>;
  signIn: (session: Session) => Promise<void>;
  signOut: () => Promise<void>;
  updateFullName: (name: string) => Promise<void>;
};

export const useSessionStore = create<SessionState>((set, get) => ({
  session: null,
  ready: false,
  async hydrate() {
    const text = await secureStorage.get(KEY);
    let session: Session | null = null;
    if (text) {
      try {
        const parsed = JSON.parse(text) as Session;
        if (parsed && typeof parsed.accessToken === 'string' && isRole(parsed.role) && !isExpired(parsed)) {
          if (parsed.fullName) {
            parsed.fullName = fixMojibake(parsed.fullName);
          }
          session = parsed;
        }
      } catch {
        session = null;
      }
      if (!session) {
        await secureStorage.remove(KEY);
      } else {
        await secureStorage.set(KEY, JSON.stringify(session));
      }
    }
    set({ session, ready: true });
  },
  async signIn(session) {
    const cleanSession = {
      ...session,
      fullName: fixMojibake(session.fullName),
    };
    await secureStorage.set(KEY, JSON.stringify(cleanSession));
    set({ session: cleanSession });
  },
  async signOut() {
    await secureStorage.remove(KEY);
    set({ session: null });
  },
  async updateFullName(name: string) {
    const current = get().session;
    if (!current) return;
    const clean = fixMojibake(name);
    const updated = { ...current, fullName: clean };
    await secureStorage.set(KEY, JSON.stringify(updated));
    set({ session: updated });
  },
}));

configureAuthBridge({
  getToken: () => {
    const session = useSessionStore.getState().session;
    return session && !isExpired(session) ? session.accessToken : null;
  },
  onUnauthorized: () => {
    void useSessionStore.getState().signOut();
  },
});
