import { useRouter } from 'expo-router';

import { useSessionStore } from '@/core/auth/sessionStore';

import { Button } from './Button';
import { EmptyView } from './StateViews';

/** Bọc màn hình chỉ dành cho người mua đã đăng nhập. */
export function RequireBuyer({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const session = useSessionStore((s) => s.session);
  if (session?.role === 'Buyer') return <>{children}</>;
  return (
    <EmptyView
      title={session ? 'Chỉ dành cho người mua' : 'Bạn chưa đăng nhập'}
      text={session ? 'Tài khoản hiện tại không phải tài khoản người mua.' : 'Đăng nhập để tiếp tục.'}
      action={session ? undefined : <Button label="Đăng nhập" onPress={() => router.push('/login')} />}
    />
  );
}
