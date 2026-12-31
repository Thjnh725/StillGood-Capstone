import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/shared/theme/tokens';
import { useChat } from '../hooks/ChatProvider';

export function ChatStatus() {
  const { client, state } = useChat();
  if (state.status === 'connected' || state.status === 'signed-out') return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Text style={styles.text}>
        {state.status === 'connecting'
          ? 'Đang kết nối tin nhắn…'
          : state.status === 'background'
            ? 'Tin nhắn đang tạm dừng.'
            : 'Mất kết nối thời gian thực. Bạn vẫn có thể tải lại lịch sử.'}
      </Text>
      {state.status === 'offline' && (
        <Pressable accessibilityRole="button" onPress={() => void client.retry()}>
          <Text style={styles.retry}>Kết nối lại</Text>
        </Pressable>
      )}
    </View>
  );
}
const styles = StyleSheet.create({
  banner: { padding: 12, backgroundColor: '#FFF5DD', gap: 6 },
  text: { color: '#644B12' },
  retry: { color: colors.primary, fontWeight: '700' },
});
