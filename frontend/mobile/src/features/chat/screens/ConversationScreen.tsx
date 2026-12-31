import { useCallback, useEffect, useRef, useState } from 'react';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSessionStore } from '@/core/auth/sessionStore';
import { colors, fonts } from '@/shared/theme/tokens';
import { useChat } from '../hooks/ChatProvider';
import { ChatStatus } from '../components/ChatStatus';
import { ChatAvatar } from '../components/ChatAvatar';
import { MessageBubble } from '../components/MessageBubble';
import { validateMessage } from '../chatClient';

export function ConversationScreen() {
  const session = useSessionStore((s) => s.session);
  const { id } = useLocalSearchParams<{ id: string }>();
  // A different account/route must never inherit a draft or local error.
  return <ConversationContent key={`${session?.role}:${session?.userId}:${id}`} />;
}

function ConversationContent() {
  const { id: parameter } = useLocalSearchParams<{ id: string }>();
  const id = Number(parameter);
  const { client, state } = useChat();
  const session = useSessionStore((s) => s.session);
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const [localError, setLocalError] = useState<string>();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const draftError = draft.trim().length > 2000 ? validateMessage(draft) : undefined;
  const list = useRef<FlatList>(null);
  const nearBottom = useRef(true);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const subShow = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const subHide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      client.open(id, session?.accessToken);
      return () => client.close();
    }, [client, id, session?.accessToken]),
  );
  const thread = state.activeId === id ? state.thread : undefined;
  const row = state.conversations.find((c) => c.maCuocTroChuyen === id);
  const seller = session?.role === 'Seller';
  const name =
    (seller ? thread?.page?.buyerName : thread?.page?.storeName) ||
    (seller ? 'Người mua' : 'Cửa hàng');
  if (!session)
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Vui lòng đăng nhập để xem hội thoại.</Text>
      </View>
    );
  if (!Number.isInteger(id) || id <= 0)
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Hội thoại không hợp lệ.</Text>
      </View>
    );
  const send = async () => {
    const content = draft;
    const validation = validateMessage(content);
    setLocalError(validation);
    if (validation) return;
    if (await client.send(content)) {
      setDraft((current) => (current === content ? '' : current));
      nearBottom.current = true;
      list.current?.scrollToEnd({ animated: true });
    }
  };
  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={insets.top + 56}
    >
      <Stack.Screen options={{ title: 'Tin nhắn', headerBackTitle: 'Trở lại' }} />
      <View style={styles.header}>
        <ChatAvatar name={name} image={seller ? undefined : row?.storeImage} />
        <View style={styles.headerText}>
          <Text style={styles.title} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.subtitle}>
            {seller
              ? row?.storeName || 'Hội thoại với người mua'
              : 'Trao đổi trực tiếp với cửa hàng'}
          </Text>
        </View>
      </View>
      <ChatStatus />
      {thread?.error && (
        <Pressable style={styles.error} onPress={() => void client.sync()}>
          <Text style={styles.errorText}>{thread.error} Chạm để tải lại.</Text>
        </Pressable>
      )}
      {thread?.loading && <ActivityIndicator style={styles.loading} color={colors.primary} />}
      <FlatList
        ref={list}
        data={thread?.messages ?? []}
        keyExtractor={(m) => String(m.maTinNhan)}
        contentContainerStyle={styles.messages}
        keyboardShouldPersistTaps="handled"
        onScroll={(e) => {
          const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
          nearBottom.current =
            contentSize.height - layoutMeasurement.height - contentOffset.y < 100;
        }}
        scrollEventThrottle={100}
        onContentSizeChange={() => {
          if (nearBottom.current && !thread?.loadingOlder)
            list.current?.scrollToEnd({ animated: false });
        }}
        ListHeaderComponent={
          thread?.hasMore ? (
            <Pressable
              style={styles.older}
              disabled={thread.loadingOlder}
              onPress={() => {
                nearBottom.current = false;
                void client.loadOlder();
              }}
            >
              <Text style={styles.link}>
                {thread.loadingOlder ? 'Đang tải…' : 'Tải tin nhắn cũ hơn'}
              </Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          !thread?.loading ? (
            <Text style={styles.empty}>Chưa có tin nhắn. Hãy bắt đầu cuộc trò chuyện.</Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <MessageBubble
            message={item}
            mine={
              item.nguoiGuiLoai === (seller ? 'SELLER' : 'BUYER') &&
              item.nguoiGuiId === session.userId
            }
          />
        )}
      />
      {(localError || draftError || thread?.sendError) && (
        <Text accessibilityLiveRegion="polite" style={styles.sendError}>
          {localError || draftError || thread?.sendError}
        </Text>
      )}
      {thread?.sendError && (
        <Pressable style={styles.older} onPress={() => void client.sync()}>
          <Text style={styles.link}>Kiểm tra lại lịch sử</Text>
        </Pressable>
      )}
      <View
        style={[
          styles.composerDock,
          { paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 10) },
        ]}
      >
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel="Nội dung tin nhắn"
            placeholder="Nhập tin nhắn…"
            placeholderTextColor="#687970"
            multiline
            style={styles.input}
            value={draft}
            onChangeText={(value) => {
              setDraft(value);
              setLocalError(undefined);
            }}
            editable={!thread?.sending}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Gửi tin nhắn"
            disabled={
              !!validateMessage(draft) ||
              !thread ||
              thread.sending ||
              thread.loading ||
              !!thread.error ||
              state.status !== 'connected'
            }
            style={[
              styles.send,
              (state.status !== 'connected' ||
                !draft.trim() ||
                !!draftError ||
                !thread ||
                thread.sending ||
                thread.loading ||
                !!thread.error) &&
                styles.disabled,
            ]}
            onPress={() => void send()}
          >
            <Text style={styles.sendLabel}>{thread?.sending ? 'Đang gửi' : 'Gửi'}</Text>
          </Pressable>
        </View>
        <Text style={styles.counter}>{draft.trim().length}/2000</Text>
      </View>
    </KeyboardAvoidingView>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F2F6F3' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerText: { flex: 1 },
  title: { fontFamily: fonts.semiBold, fontSize: 16, color: '#163829' },
  subtitle: { color: '#687970', fontSize: 12, marginTop: 4 },
  messages: { padding: 14, flexGrow: 1 },
  emptyBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#F2F6F3',
  },
  emptyText: { textAlign: 'center', color: '#687970', fontSize: 15, lineHeight: 22 },
  empty: { padding: 24, textAlign: 'center', color: '#687970', fontSize: 14, lineHeight: 20 },
  loading: { padding: 14 },
  error: { padding: 12, backgroundColor: '#FFEDED' },
  errorText: { color: '#AC2020', fontSize: 13 },
  sendError: { padding: 10, color: '#AC2020', backgroundColor: '#FFEDED' },
  older: { padding: 12, alignItems: 'center' },
  link: { color: colors.primary, fontWeight: '600' },
  composerDock: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 4,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#DDE5DF',
    backgroundColor: '#F8FAF9',
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    minHeight: 44,
    maxHeight: 130,
    fontSize: 15,
    color: '#172B24',
    textAlignVertical: 'center',
  },
  send: {
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendLabel: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  disabled: { opacity: 0.45 },
  counter: {
    fontSize: 11,
    color: '#687970',
    textAlign: 'right',
    paddingRight: 4,
  },
});
