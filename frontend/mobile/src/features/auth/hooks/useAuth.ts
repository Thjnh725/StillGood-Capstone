import { useMutation } from '@tanstack/react-query';

import { useSessionStore } from '@/core/auth/sessionStore';

import { loginBuyer, logout, registerBuyer } from '../api/authApi';

export function useLogin() {
  const signIn = useSessionStore((s) => s.signIn);
  return useMutation({
    mutationFn: loginBuyer,
    onSuccess: (session) => signIn(session),
  });
}

export function useRegister() {
  return useMutation({ mutationFn: registerBuyer });
}

export function useLogout() {
  const signOut = useSessionStore((s) => s.signOut);
  return useMutation({
    mutationFn: async () => {
      try {
        await logout();
      } catch {
        /* token có thể đã hết hạn; vẫn đăng xuất cục bộ */
      }
    },
    onSettled: () => signOut(),
  });
}
