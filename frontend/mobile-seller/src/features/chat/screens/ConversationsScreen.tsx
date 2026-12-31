import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSessionStore } from '@/core/auth/sessionStore';
import { colors, fonts } from '@/shared/theme/tokens';
import { useChat } from '../hooks/ChatProvider';
import { ChatStatus } from '../components/ChatStatus';
import { ChatAvatar } from '../components/ChatAvatar';
import { messageTime } from '../components/MessageBubble';

export function ConversationsScreen() {
  const { client, state } = useChat();
  const session = useSessionStore((s) => s.session);
  const router = useRouter();
  const [search, setSearch] = useState('');
  useFocusEffect(
    useCallback(() => {
      void client.refreshList();
    }, [client]),
  );
  if (!session || !['Buyer', 'Seller'].includes(session.role))
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>Vui lòng đăng nhập để xem tin nhắn.</Text>
        <Pressable onPress={() => router.push('/login')}>
          <Text style={styles.link}>Đăng nhập</Text>
        </Pressable>
      </View>
    );
  const seller = session.role === 'Seller';
  const rows = state.conversations.filter(
    (c) =>
      (seller ? c.buyerName : c.storeName)
        ?.toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()) || !search.trim(),
  );
  return (
    <View style={styles.screen}>
      <ChatStatus />
      <TextInput
        style={styles.search}
        placeholder={seller ? 'Tìm người mua' : 'Tìm cửa hàng'}
        placeholderTextColor="#687970"
        value={search}
        onChangeText={setSearch}
        accessibilityLabel="Tìm hội thoại"
      />
      {state.listError && (
        <Pressable onPress={() => void client.refreshList()} style={styles.error}>
          <Text style={styles.errorText}>{state.listError} Chạm để thử lại.</Text>
        </Pressable>
      )}
      <FlatList
        data={rows}
        keyExtractor={(c) => String(c.maCuocTroChuyen)}
        contentContainerStyle={styles.listContent}
        refreshing={state.listLoading}
        onRefresh={() => void client.refreshList()}
        ListEmptyComponent={
          <View style={styles.empty}>
            {state.listLoading ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Text style={styles.emptyText}>
                {search
                  ? 'Không tìm thấy hội thoại.'
                  : 'Chưa có hội thoại. Tin nhắn với người mua sẽ xuất hiện ở đây.'}
              </Text>
            )}
          </View>
        }
        renderItem={({ item: c }) => {
          const name = (seller ? c.buyerName : c.storeName) || (seller ? 'Người mua' : 'Cửa hàng');
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${c.unreadCount} tin chưa đọc`}
              style={styles.row}
              onPress={() =>
                router.push({ pathname: '/chat/[id]', params: { id: c.maCuocTroChuyen } })
              }
            >
              <ChatAvatar name={name} image={seller ? undefined : c.storeImage} />
              <View style={styles.body}>
                <Text numberOfLines={1} style={styles.name}>
                  {name}
                </Text>
                {seller && (
                  <Text style={styles.sub} numberOfLines={1}>
                    {c.storeName}
                  </Text>
                )}
                <Text style={styles.sub} numberOfLines={1}>
                  {c.lastMessage || 'Chưa có tin nhắn'}
                </Text>
              </View>
              <View style={styles.meta}>
                <Text style={styles.time}>
                  {c.lastMessageAt ? messageTime(c.lastMessageAt) : ''}
                </Text>
                {c.unreadCount > 0 && (
                  <Text style={styles.badge}>{c.unreadCount > 99 ? '99+' : c.unreadCount}</Text>
                )}
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F5F8F6' },
  listContent: { paddingBottom: 24 },
  search: {
    margin: 14,
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DDE5DF',
    color: '#172B24',
    fontSize: 15,
  },
  empty: { padding: 28, alignItems: 'center', gap: 14 },
  emptyText: { color: '#687970', textAlign: 'center', fontSize: 14, lineHeight: 20 },
  link: { color: colors.primary, fontWeight: '700' },
  error: { padding: 14, backgroundColor: '#FEECEC' },
  errorText: { color: '#AC2020', fontSize: 13 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EDF1EE',
  },
  body: { flex: 1, gap: 4 },
  name: { fontFamily: fonts.semiBold, fontSize: 16, color: '#163829' },
  sub: { fontSize: 13, color: '#687970' },
  meta: { alignItems: 'flex-end', gap: 7, maxWidth: 100 },
  time: { fontSize: 10, color: '#687970' },
  badge: {
    backgroundColor: colors.primary,
    color: '#FFFFFF',
    borderRadius: 12,
    minWidth: 24,
    textAlign: 'center',
    padding: 3,
    overflow: 'hidden',
  },
});
