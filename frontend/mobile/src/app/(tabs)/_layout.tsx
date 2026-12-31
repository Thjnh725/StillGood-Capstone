import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCart } from '@/features/cart/hooks/useCart';
import { useChat } from '@/features/chat/hooks/ChatProvider';
import { colors, fonts } from '@/shared/theme/tokens';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

function tabIcon(activeName: IconName, inactiveName: IconName) {
  function TabIcon({ focused, color, size }: { focused: boolean; color: unknown; size: number }) {
    const iconColor = typeof color === 'string' ? color : colors.primary;
    return <Ionicons name={focused ? activeName : inactiveName} color={iconColor} size={size} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  const { unread } = useChat();
  const insets = useSafeAreaInsets();
  const cartQuery = useCart();
  const cartCount = cartQuery.data?.lines.reduce((acc, l) => acc + l.quantity, 0) ?? 0;
  const bottomInset = Math.max(insets.bottom, 6);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.primary },
        headerTintColor: '#FFFFFF',
        headerTitleStyle: { fontFamily: fonts.bold, fontSize: 17 },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: colors.border,
          height: 54 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontFamily: fonts.semiBold, fontSize: 11 },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          headerShown: false,
          tabBarLabel: 'Trang chủ',
          tabBarIcon: tabIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="cart"
        options={{
          title: 'Giỏ hàng của bạn',
          tabBarLabel: 'Giỏ hàng',
          tabBarIcon: tabIcon('cart', 'cart-outline'),
          tabBarBadge: cartCount > 0 ? (cartCount > 99 ? '99+' : cartCount) : undefined,
          tabBarBadgeStyle: {
            backgroundColor: colors.price,
            fontFamily: fonts.black,
            fontSize: 10,
            color: '#FFFFFF',
          },
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Đơn hàng của tôi',
          tabBarLabel: 'Đơn hàng',
          tabBarIcon: tabIcon('receipt', 'receipt-outline'),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Tài khoản',
          tabBarLabel: 'Tài khoản',
          tabBarIcon: tabIcon('person', 'person-outline'),
        }}
      />
      <Tabs.Screen name="messages" options={{ title: 'Tin nhắn', tabBarLabel: 'Tin nhắn', tabBarIcon: tabIcon('chatbubbles', 'chatbubbles-outline'), tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined }} />
    </Tabs>
  );
}
