import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/shared/theme/tokens';
import { useChat } from '@/features/chat/hooks/ChatProvider';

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
  const bottomInset = Math.max(insets.bottom, 6);

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textLight,
        tabBarStyle: [
          styles.tabBar,
          {
            height: 56 + bottomInset,
            paddingBottom: bottomInset,
          },
        ],
        tabBarLabelStyle: styles.tabLabel,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Tổng quan',
          tabBarIcon: tabIcon('grid', 'grid-outline'),
        }}
      />
      <Tabs.Screen
        name="orders"
        options={{
          title: 'Đơn hàng',
          tabBarIcon: tabIcon('receipt', 'receipt-outline'),
        }}
      />
      <Tabs.Screen
        name="products"
        options={{
          title: 'Sản phẩm & Lô',
          tabBarIcon: tabIcon('cube', 'cube-outline'),
        }}
      />
      <Tabs.Screen
        name="store"
        options={{
          title: 'Cửa hàng & Ví',
          tabBarIcon: tabIcon('storefront', 'storefront-outline'),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Tin nhắn',
          headerShown: true,
          headerStyle: { backgroundColor: '#FFFFFF' },
          headerTintColor: colors.text,
          headerTitleStyle: { fontFamily: fonts.bold, fontSize: 18 },
          tabBarIcon: tabIcon('chatbubbles', 'chatbubbles-outline'),
          tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 6,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  tabLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    marginTop: 2,
  },
});
