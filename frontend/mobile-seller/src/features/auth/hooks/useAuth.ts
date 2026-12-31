import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { http } from '@/core/api/httpClient';
import { sessionFromLogin } from '@/core/auth/session';
import { useSessionStore } from '@/core/auth/sessionStore';
import { useSellerStore, type SellerStoreModel } from '@/core/store/sellerStore';

export interface SellerLoginCredentials {
  username: string;
  password: string;
}

export function useSellerLogin() {
  const queryClient = useQueryClient();
  const signIn = useSessionStore((s) => s.signIn);
  const setStores = useSellerStore((s) => s.setStores);

  return useMutation({
    mutationFn: async (credentials: SellerLoginCredentials) => {
      const trimmedUsername = credentials.username.trim();
      const res = await http.post('/api/auth/login?role=seller', {
        username: trimmedUsername,
        password: credentials.password,
      });

      const session = sessionFromLogin(res.data);
      if (session.role !== 'Seller') {
        throw new Error('Tài khoản này không có quyền Người bán.');
      }

      await signIn(session);

      // Fetch seller stores immediately
      try {
        const storeRes = await http.get<SellerStoreModel[]>('/api/stores/mine');
        if (Array.isArray(storeRes.data)) {
          setStores(storeRes.data);
        }
      } catch {
        // Fallback if empty
      }

      queryClient.clear();
      return session;
    },
  });
}

export function useSellerLogout() {
  const signOut = useSessionStore((s) => s.signOut);
  const router = useRouter();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      try {
        await http.post('/api/auth/logout');
      } catch {
        // Best effort
      }
      await signOut();
      useSellerStore.setState({ stores: [], activeStoreId: null, activeStore: null });
      queryClient.clear();
      router.replace('/login');
    },
  });
}

