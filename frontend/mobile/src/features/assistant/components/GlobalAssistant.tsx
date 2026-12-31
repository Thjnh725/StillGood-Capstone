import { Ionicons } from '@expo/vector-icons';
import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { http } from '@/core/api/httpClient';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { money } from '@/shared/utils/format';
import { list, num, raw, str } from '@/shared/utils/parse';

import { useAssistantStore } from '../store/assistantStore';

interface SuggestedQuestion {
  id: string;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  query: string;
}

const QUICK_SUGGESTIONS: SuggestedQuestion[] = [
  {
    id: 'breakfast',
    title: 'Ăn sáng tiết kiệm',
    subtitle: 'Món ngon dưới 30.000đ',
    icon: 'nutrition-outline',
    query: 'Gợi ý món ăn sáng dưới 30.000đ',
  },
  {
    id: 'deals',
    title: 'Săn Deal giảm sâu',
    subtitle: 'Tiết kiệm từ 30% - 70%',
    icon: 'flame-outline',
    query: 'Có sản phẩm nào đang giảm giá sâu hôm nay?',
  },
  {
    id: 'rescue',
    title: 'Giải cứu thực phẩm',
    subtitle: 'Cận hạn trong 3 ngày tới',
    icon: 'leaf-outline',
    query: 'Có sản phẩm nào sắp hết hạn trong 3 ngày tới không?',
  },
  {
    id: 'safety',
    title: 'Hạn dùng & Bảo quản',
    subtitle: 'Chính sách kiểm định StillGood',
    icon: 'shield-checkmark-outline',
    query: 'Chính sách kiểm tra hạn sử dụng tại StillGood như thế nào?',
  },
];

interface AssistantProduct {
  id: number;
  name: string;
  price: number;
  originalPrice: number;
  discount: number;
  image: string;
  storeName?: string;
  expiry?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  products?: AssistantProduct[];
}

export function GlobalAssistant() {
  const router = useRouter();
  const pathname = usePathname() || '';
  const insets = useSafeAreaInsets();

  const { isOpen, openAssistant, closeAssistant, contextStoreId } = useAssistantStore();

  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([{
    id: 'welcome',
    role: 'assistant',
    text: 'Xin chào! Mình là Trợ lý AI của StillGood. Mình có thể giúp bạn tìm các ưu đãi thực phẩm cận hạn giá hời nhất, giải cứu thực phẩm chất lượng và tư vấn hạn dùng an toàn. Bạn cần tìm gì hôm nay?',
  }]);
  const messageSequence = useRef(0);
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const isFloatingHidden =
    pathname.startsWith('/chat') ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/cart' ||
    pathname === '/checkout';

  // Tính toán vị trí đáy thông minh để KHÔNG che Tab bar hay nút Mua ngay
  const getBottomOffset = () => {
    // 1. Màn hình thuộc nhóm Tabs (Home, Orders, Account, Messages)
    const isTabScreen =
      pathname === '/' ||
      pathname === '/(tabs)' ||
      pathname === '/(tabs)/' ||
      pathname === '/(tabs)/index' ||
      pathname.includes('/cart') ||
      pathname.includes('/orders') ||
      pathname.includes('/account') ||
      pathname === '/messages';

    if (isTabScreen) {
      // Nằm trên thanh Bottom Navigation Bar (~56px + insets.bottom)
      return insets.bottom + 66;
    }

    // 2. Màn hình Chi tiết sản phẩm (có thanh bar Thêm giỏ / Mua ngay ở đáy)
    if (pathname.includes('/product/')) {
      return insets.bottom + 88;
    }

    // 3. Màn hình Checkout / Thanh toán
    if (pathname.includes('/checkout')) {
      return insets.bottom + 88;
    }

    // 4. Các màn hình khác (Store detail, Addresses, Notifications...)
    return insets.bottom + 18;
  };

  const bottomOffset = getBottomOffset();

  // Cuộn xuống tin nhắn mới nhất
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages, isOpen]);

  const handleSend = async (questionText: string) => {
    const text = questionText.trim();
    if (!text || loading) return;

    setInput('');
    const userMsgId = 'user-' + ++messageSequence.current;
    setMessages((prev) => [...prev, { id: userMsgId, role: 'user', text }]);
    setLoading(true);

    try {
      // Phân tích từ khóa câu hỏi để tìm sản phẩm phù hợp từ API
      const lower = text.toLowerCase();
      let searchParam: string | undefined;
      let categoryIdParam: number | undefined;

      if (lower.includes('sáng') || lower.includes('bánh') || lower.includes('sữa')) {
        searchParam = 'bánh';
      } else if (lower.includes('giảm') || lower.includes('deal') || lower.includes('rẻ')) {
        searchParam = undefined;
      } else if (lower.includes('giải cứu') || lower.includes('hạn')) {
        searchParam = undefined;
      } else {
        searchParam = text;
      }

      // Gọi API lấy sản phẩm thực tế từ server
      const res = await http.get('/api/products', {
        params: {
          search: searchParam,
          categoryId: categoryIdParam,
          storeId: contextStoreId,
          page: 1,
          pageSize: 6,
        },
      });

      const rawItems = list(raw(res.data).items);
      const matchedProducts: AssistantProduct[] = rawItems.map((item) => {
        const r = raw(item);
        return {
          id: num(r.maSanPham),
          name: str(r.tenSanPham),
          price: num(r.giaHienTai) || num(r.giaGoc),
          originalPrice: num(r.giaGoc),
          discount: Math.round(num(r.phanTramGiamGia) || 0),
          image: str(r.hinhAnh),
          storeName: str(r.tenCuaHang),
          expiry: str(r.hanSuDungGanNhat),
        };
      });

      // Tạo câu trả lời thông minh dựa theo ngữ cảnh
      let replyText = '';
      if (lower.includes('hạn sử dụng') || lower.includes('chính sách') || lower.includes('kiểm định')) {
        replyText =
          'Tại StillGood, mọi sản phẩm đều được kiểm định nguồn gốc nghiêm ngặt. Hệ thống hiển thị minh bạch hạn dùng theo từng lô hàng thực tế và áp dụng thuật toán giảm giá lũy tiến để giảm thiểu lãng phí thực phẩm.';
      } else if (matchedProducts.length > 0) {
        if (lower.includes('30') || lower.includes('tiết kiệm') || lower.includes('sáng')) {
          replyText = `Dưới đây là một số gợi ý thực phẩm ngon, tiết kiệm giá tốt nhất mà bạn có thể tham khảo:`;
        } else if (lower.includes('giải cứu') || lower.includes('gấp')) {
          replyText = `Dưới đây là các sản phẩm cận hạn đang được trợ giá giải cứu sâu nhất:`;
        } else {
          replyText = `Mình đã tìm thấy ${matchedProducts.length} sản phẩm phù hợp với nhu cầu của bạn:`;
        }
      } else {
        replyText =
          'Mình chưa tìm thấy sản phẩm nào khớp hoàn toàn với yêu cầu này. Bạn thử tìm kiếm với tên sản phẩm cụ thể hơn nhé!';
      }

      const aiMsgId = 'ai-' + ++messageSequence.current;
      setMessages((prev) => [
        ...prev,
        {
          id: aiMsgId,
          role: 'assistant',
          text: replyText,
          products: matchedProducts.length > 0 ? matchedProducts : undefined,
        },
      ]);
    } catch {
      const aiMsgId = 'ai-err-' + ++messageSequence.current;
      setMessages((prev) => [
        ...prev,
        {
          id: aiMsgId,
          role: 'assistant',
          text: 'Rất tiếc, kết nối đến hệ thống tư vấn đang bận. Bạn có thể thử lại câu hỏi sau giây lát nhé.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleProductPress = (productId: number) => {
    closeAssistant();
    router.push({ pathname: '/product/[id]', params: { id: String(productId) } });
  };

  return (
    <>
      {/* 1. NÚT NỔI TOÀN ỨNG DỤNG (Floating Button) */}
      {!isFloatingHidden && (
        <Pressable
          style={[styles.floatingLauncher, { bottom: bottomOffset }]}
          onPress={() => openAssistant()}
          accessibilityRole="button"
          accessibilityLabel="Mở Trợ lý AI"
        >
          <View style={styles.launcherIconBox}>
            <Ionicons name="sparkles" size={17} color="#164F2F" />
          </View>
          <Text style={styles.launcherText}>Trợ lý AI</Text>
        </Pressable>
      )}

      {/* 2. MODAL DIALOG TRỢ LÝ AI (Assistant Dialog) */}
      <Modal
        visible={isOpen}
        animationType="slide"
        transparent
        onRequestClose={closeAssistant}
      >
        <View style={[styles.modalBackdrop, { paddingTop: insets.top }]}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalKeyboardAvoid}
          >
            <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 12) }]}>
              {/* Sheet Header */}
              <View style={styles.sheetHeader}>
                <View style={styles.headerTitleRow}>
                  <View style={styles.headerIconWrapper}>
                    <Ionicons name="sparkles" size={18} color="#087F45" />
                  </View>
                  <View>
                    <Text style={styles.headerTitle}>Trợ lý AI StillGood</Text>
                    <Text style={styles.headerSub}>Tư vấn thực phẩm cận date & tiết kiệm</Text>
                  </View>
                </View>

                <Pressable
                  style={styles.closeBtn}
                  onPress={closeAssistant}
                  hitSlop={8}
                  accessibilityLabel="Đóng trợ lý AI"
                >
                  <Ionicons name="close" size={22} color={colors.textMuted} />
                </Pressable>
              </View>

              {/* Chat Transcript Area */}
              <ScrollView
                ref={scrollRef}
                style={styles.chatScroll}
                contentContainerStyle={styles.chatScrollContent}
                showsVerticalScrollIndicator={false}
              >
                {/* Quick suggestions pills */}
                <View style={styles.suggestionsContainer}>
                  <Text style={styles.suggestionsTitle}>Gợi ý câu hỏi phổ biến:</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.suggestionsRow}
                  >
                    {QUICK_SUGGESTIONS.map((sug) => (
                      <Pressable
                        key={sug.id}
                        style={styles.suggestionCard}
                        onPress={() => handleSend(sug.query)}
                      >
                        <Ionicons name={sug.icon} size={15} color={colors.primary} />
                        <View>
                          <Text style={styles.suggestionCardTitle}>{sug.title}</Text>
                          <Text style={styles.suggestionCardSub}>{sug.subtitle}</Text>
                        </View>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>

                {/* Messages List */}
                {messages.map((msg) => (
                  <View
                    key={msg.id}
                    style={[
                      styles.messageBubble,
                      msg.role === 'user' ? styles.userBubble : styles.assistantBubble,
                    ]}
                  >
                    {msg.role === 'assistant' && (
                      <View style={styles.assistantAvatar}>
                        <Ionicons name="sparkles" size={12} color="#087F45" />
                      </View>
                    )}
                    <View style={styles.bubbleTextContainer}>
                      <Text
                        style={[
                          styles.messageText,
                          msg.role === 'user' ? styles.userMessageText : styles.assistantMessageText,
                        ]}
                      >
                        {msg.text}
                      </Text>

                      {/* Render Product Cards inside Assistant reply */}
                      {msg.products && msg.products.length > 0 && (
                        <View style={styles.productsList}>
                          {msg.products.map((p) => (
                            <Pressable
                              key={p.id}
                              style={styles.aiProductCard}
                              onPress={() => handleProductPress(p.id)}
                            >
                              <View style={styles.aiProductImgBox}>
                                <RemoteImage src={p.image} style={styles.aiProductImg} />
                              </View>
                              <View style={styles.aiProductInfo}>
                                <Text style={styles.aiProductName} numberOfLines={2}>
                                  {p.name}
                                </Text>
                                <View style={styles.aiProductPriceRow}>
                                  <Text style={styles.aiProductPrice}>{money(p.price)}</Text>
                                  {p.discount > 0 && (
                                    <View style={styles.aiDiscountBadge}>
                                      <Text style={styles.aiDiscountText}>−{p.discount}%</Text>
                                    </View>
                                  )}
                                </View>
                                {p.storeName ? (
                                  <Text style={styles.aiProductStore} numberOfLines={1}>
                                    🏪 {p.storeName}
                                  </Text>
                                ) : null}
                              </View>
                              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
                            </Pressable>
                          ))}
                        </View>
                      )}
                    </View>
                  </View>
                ))}

                {loading && (
                  <View style={styles.loadingBubble}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={styles.loadingText}>Trợ lý đang tìm câu trả lời tốt nhất…</Text>
                  </View>
                )}
              </ScrollView>

              {/* Chat Input Bar */}
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.textInput}
                  placeholder="Hỏi về món ăn, hạn dùng, giá tốt..."
                  placeholderTextColor={colors.textMuted}
                  value={input}
                  onChangeText={setInput}
                  returnKeyType="send"
                  onSubmitEditing={() => handleSend(input)}
                  editable={!loading}
                />
                <Pressable
                  style={[styles.sendBtn, (!input.trim() || loading) && styles.sendBtnDisabled]}
                  onPress={() => handleSend(input)}
                  disabled={!input.trim() || loading}
                >
                  <Ionicons name="send" size={17} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // Nút nổi cố định góc phải
  floatingLauncher: {
    position: 'absolute',
    right: 16,
    zIndex: 999,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#087F45',
    paddingVertical: 7,
    paddingHorizontal: 14,
    paddingLeft: 7,
    borderRadius: radius.pill,
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  launcherIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFDA27',
    alignItems: 'center',
    justifyContent: 'center',
  },
  launcherText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },

  // Modal Backdrop
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  modalKeyboardAvoid: {
    width: '100%',
    maxHeight: '88%',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    height: '100%',
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
  },

  // Sheet Header
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: '#F3F4F6',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  headerSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  closeBtn: {
    padding: 4,
  },

  // Chat Area
  chatScroll: {
    flex: 1,
  },
  chatScrollContent: {
    padding: 16,
    gap: 12,
  },

  // Quick suggestions
  suggestionsContainer: {
    marginBottom: 8,
  },
  suggestionsTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 8,
  },
  suggestionsRow: {
    gap: 8,
  },
  suggestionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  suggestionCardTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.text,
  },
  suggestionCardSub: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textMuted,
  },

  // Message Bubbles
  messageBubble: {
    flexDirection: 'row',
    maxWidth: '92%',
    marginVertical: 4,
    gap: 8,
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: colors.primary,
    borderRadius: 18,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  assistantBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#F3F4F6',
    borderRadius: 18,
    borderBottomLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  assistantAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  bubbleTextContainer: {
    flex: 1,
  },
  messageText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 20,
  },
  userMessageText: {
    color: '#FFFFFF',
  },
  assistantMessageText: {
    color: '#1F2937',
  },

  // Recommended Products inside chat
  productsList: {
    marginTop: 10,
    gap: 8,
  },
  aiProductCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    gap: 10,
  },
  aiProductImgBox: {
    width: 50,
    height: 50,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: '#F3F4F6',
  },
  aiProductImg: {
    width: '100%',
    height: '100%',
  },
  aiProductInfo: {
    flex: 1,
    gap: 2,
  },
  aiProductName: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.text,
  },
  aiProductPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  aiProductPrice: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.price,
  },
  aiDiscountBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
  },
  aiDiscountText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: '#DC2626',
  },
  aiProductStore: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },

  // Loading bubble
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#F3F4F6',
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  loadingText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },

  // Input Bar
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 8,
    borderTopWidth: 1,
    borderColor: '#F3F4F6',
  },
  textInput: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    paddingHorizontal: 16,
    paddingVertical: 9,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
});
