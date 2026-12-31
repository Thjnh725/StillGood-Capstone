import { StyleSheet, Text, View } from 'react-native';
import { colors } from '@/shared/theme/tokens';
import type { ChatMessage } from '../types';

export function messageTime(value: string): string {
  // API DateTime UTC may omit Z. Interpret that form as UTC, never as device local time.
  const date = new Date(/(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
}
export function MessageBubble({ message, mine }: { message: ChatMessage; mine: boolean }) {
  return (
    <View style={[styles.row, mine && styles.mineRow]}>
      <View style={[styles.bubble, mine && styles.mine]}>
        <Text selectable style={[styles.content, mine && styles.mineText]}>
          {message.noiDung}
        </Text>
        <Text style={[styles.time, mine && styles.mineText]}>
          {messageTime(message.thoiGian)}
          {mine ? ' · Đã gửi' : ''}
        </Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  row: { alignItems: 'flex-start', marginVertical: 5 },
  mineRow: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: '85%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  mine: { backgroundColor: colors.primary, borderColor: colors.primary },
  content: { color: '#172B24', fontSize: 16, lineHeight: 24 },
  mineText: { color: '#FFFFFF' },
  time: { color: '#687970', fontSize: 11, marginTop: 6 },
});
