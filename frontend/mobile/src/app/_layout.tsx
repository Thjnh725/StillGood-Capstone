import {
  BeVietnamPro_400Regular,
  BeVietnamPro_500Medium,
  BeVietnamPro_600SemiBold,
  BeVietnamPro_700Bold,
  BeVietnamPro_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/be-vietnam-pro';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { ApiError } from '@/core/api/apiError';
import { useSessionStore } from '@/core/auth/sessionStore';
import { GlobalAssistant } from '@/features/assistant/components/GlobalAssistant';
import { ChatProvider } from '@/features/chat/hooks/ChatProvider';
import { colors, fonts } from '@/shared/theme/tokens';
import { SplashLoadingView } from '@/shared/ui/SplashLoadingView';

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Không thử lại lỗi 4xx (sai quyền, không tìm thấy, hết phiên): thử lại không đổi kết quả.
        retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
        refetchOnWindowFocus: false,
        staleTime: 15_000,
      },
    },
  });
}

export default function RootLayout() {
  const [client] = useState(makeQueryClient);
  const hydrate = useSessionStore((s) => s.hydrate);
  const ready = useSessionStore((s) => s.ready);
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
    const timer = setTimeout(() => {
      if (!useSessionStore.getState().ready) {
        useSessionStore.setState({ ready: true });
      }
    }, 1500);
    void hydrate().finally(() => clearTimeout(timer));
  }, [hydrate]);

  // Hết phiên (401) thì xóa cache dữ liệu riêng tư để tài khoản sau không thấy dữ liệu của tài khoản trước.
  const hasSession = useSessionStore((s) => s.session !== null);
  useEffect(() => {
    if (!hasSession) client.removeQueries({ queryKey: ['cart'] });
    if (!hasSession) client.removeQueries({ queryKey: ['orders'] });
    if (!hasSession) client.removeQueries({ queryKey: ['addresses'] });
    if (!hasSession) client.removeQueries({ queryKey: ['notifications'] });
  }, [hasSession, client]);

  const isInitializing = (!fontsLoaded && !fontError && !fontTimeout) || !ready;

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      {isInitializing ? (
        <SplashLoadingView fontsLoaded={fontsLoaded} />
      ) : (
        <QueryClientProvider client={client}>
          <ChatProvider>
          <StatusBar style="light" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.primary },
              headerTintColor: '#fff',
              headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
              headerShadowVisible: false,
              statusBarStyle: 'light',
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
            <Stack.Screen name="login" options={{ title: 'Đăng nhập', headerBackTitle: 'Trở lại' }} />
            <Stack.Screen name="register" options={{ title: 'Đăng ký tài khoản', headerBackTitle: 'Trở lại' }} />
            <Stack.Screen name="product/[id]" options={{ title: 'Chi tiết sản phẩm' }} />
            <Stack.Screen name="store/[id]" options={{ title: 'Cửa hàng', headerBackTitle: 'Trở lại' }} />
            <Stack.Screen name="orders/[id]" options={{ title: 'Chi tiết đơn hàng' }} />
            <Stack.Screen name="addresses" options={{ title: 'Sổ địa chỉ' }} />
            <Stack.Screen name="checkout" options={{ title: 'Xác nhận đặt hàng' }} />
            <Stack.Screen name="notifications" options={{ headerShown: false }} />
            <Stack.Screen name="chat/[id]" options={{ title: 'Tin nhắn', headerBackTitle: 'Trở lại' }} />
          </Stack>
          <GlobalAssistant />
          </ChatProvider>
        </QueryClientProvider>
      )}
    </SafeAreaProvider>
  );
}
