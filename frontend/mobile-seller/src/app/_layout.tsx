import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '@/core/api/apiError';
import { configureAuthBridge } from '@/core/api/httpClient';
import { useSessionStore } from '@/core/auth/sessionStore';
import { ChatProvider } from '@/features/chat/hooks/ChatProvider';
import { colors, fonts } from '@/shared/theme/tokens';
import { SplashLoadingView } from '@/shared/ui/SplashLoadingView';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
        refetchOnWindowFocus: false,
        staleTime: 15_000,
      },
    },
  });
}

export default function RootLayout() {
  const [client] = useState(makeQueryClient);
  const router = useRouter();
  const segments = useSegments();

  const hydrate = useSessionStore((s) => s.hydrate);
  const ready = useSessionStore((s) => s.ready);
  const session = useSessionStore((s) => s.session);

  const [fontsLoaded, fontError] = useFonts({
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_800ExtraBold,
  });

  const [fontTimeout, setFontTimeout] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFontTimeout(true), 1500);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    configureAuthBridge({
      getToken: () => useSessionStore.getState().session?.accessToken ?? null,
      onUnauthorized: () => {
        void useSessionStore.getState().signOut();
        router.replace('/login');
      },
    });

    const timer = setTimeout(() => {
      if (!useSessionStore.getState().ready) {
        useSessionStore.setState({ ready: true });
      }
    }, 1500);
    void hydrate().finally(() => clearTimeout(timer));
  }, [hydrate, router]);

  // Auth Protection Gate
  useEffect(() => {
    if (!ready) return;
    const inAuthGroup = segments[0] === 'login';

    if (!session && !inAuthGroup) {
      router.replace('/login');
    } else if (session && inAuthGroup) {
      router.replace('/(tabs)');
    }
  }, [session, ready, segments, router]);

  const isInitializing = (!fontsLoaded && !fontError && !fontTimeout) || !ready;

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {isInitializing ? (
        <SplashLoadingView fontsLoaded={fontsLoaded} />
      ) : (
        <QueryClientProvider client={client}>
          <ChatProvider>
          <StatusBar style={segments[0] === '(tabs)' || segments[0] === 'login' ? 'dark' : 'light'} />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.primary },
              headerTintColor: '#FFFFFF',
              headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
              headerShadowVisible: false,
              statusBarStyle: 'light',
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false, statusBarStyle: 'dark' }} />
            <Stack.Screen name="login" options={{ headerShown: false, statusBarStyle: 'dark' }} />
            <Stack.Screen
              name="order/[id]"
              options={{ title: 'Chi tiết đơn hàng', headerBackTitle: 'Trở lại' }}
            />
            <Stack.Screen
              name="product/[id]"
              options={{ title: 'Chi tiết sản phẩm & Lô', headerBackTitle: 'Trở lại' }}
            />
            <Stack.Screen
              name="product/create"
              options={{ title: 'Đăng bán sản phẩm mới', headerBackTitle: 'Trở lại' }}
            />
            <Stack.Screen
              name="pickup/scan"
              options={{ title: 'Quét nhận hàng đối soát', headerBackTitle: 'Trở lại' }}
            />
            <Stack.Screen
              name="chat/[id]"
              options={{ title: 'Tin nhắn', headerBackTitle: 'Trở lại' }}
            />
          </Stack>
          </ChatProvider>
        </QueryClientProvider>
      )}
    </SafeAreaProvider>
  );
}
