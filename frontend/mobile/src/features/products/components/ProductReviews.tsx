import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useSessionStore } from '@/core/auth/sessionStore';
import { http } from '@/core/api/httpClient';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { formatApiDate } from '@/shared/utils/datetime';
import { list, num, raw, str } from '@/shared/utils/parse';

interface ReviewMedia {
  url: string;
  type: string;
}

interface ReviewItem {
  id: number;
  stars: number;
  title: string;
  content: string;
  time: string;
  tag?: string;
  media: ReviewMedia[];
}

const REVIEW_TAG_LABELS: Record<string, string> = {
  CHAT_LUONG: 'Chất lượng sản phẩm',
  DONG_GOI: 'Đóng gói',
  VAN_CHUYEN: 'Vận chuyển',
};

export function ProductReviews({ productId }: { productId: number }) {
  const session = useSessionStore((s) => s.session);
  const [starFilter, setStarFilter] = useState<number>(0);
  const [mediaOnly, setMediaOnly] = useState<boolean>(false);

  const { data: reviews = [], isLoading } = useQuery({
    queryKey: ['reviews', productId, starFilter, mediaOnly],
    queryFn: async (): Promise<ReviewItem[]> => {
      const res = await http.get('/api/reviews', {
        params: {
          productId,
          stars: starFilter > 0 ? starFilter : undefined,
          hasMedia: mediaOnly ? true : undefined,
        },
      });

      return list(res.data).map((r) => {
        const item = raw(r);
        const rawMedia = Array.isArray(item.media) ? (item.media as unknown[]) : [];
        return {
          id: num(item.maDanhGia),
          stars: num(item.soSao),
          title: str(item.tieuDe),
          content: str(item.noiDung),
          time: str(item.thoiGian),
          tag: str(item.tagPhanLoai) || undefined,
          media: rawMedia.map((m) => {
            const rawM = raw(m);
            return {
              url: str(rawM.url),
              type: str(rawM.loaiMedia),
            };
          }),
        };
      });
    },
    staleTime: 60_000,
  });

  const handleReport = (reviewId: number) => {
    if (!session) {
      Alert.alert('Yêu cầu đăng nhập', 'Vui lòng đăng nhập để gửi báo cáo đánh giá.');
      return;
    }

    Alert.prompt(
      `Báo cáo đánh giá #${reviewId}`,
      'Vui lòng nhập lý do báo cáo đánh giá này:',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Gửi quản trị viên',
          onPress: (reason) => {
            if (!reason?.trim()) return;
            http
              .post(`/api/reviews/${reviewId}/reports`, { lyDo: reason.trim() })
              .then(() => {
                Alert.alert('Thành công', 'Đã gửi báo cáo cho quản trị viên. Bạn có thể theo dõi ở mục Hỗ trợ.');
              })
              .catch((e: Error) => Alert.alert('Lỗi', e.message || 'Không gửi được báo cáo.'));
          },
        },
      ],
      'plain-text',
    );
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Đánh giá từ người đã mua</Text>

      {/* Filter Chips Bar */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        <Pressable
          onPress={() => setStarFilter(0)}
          style={[styles.chip, starFilter === 0 && styles.chipActive]}
        >
          <Text style={[styles.chipText, starFilter === 0 && styles.chipTextActive]}>
            Tất cả
          </Text>
        </Pressable>

        {[5, 4, 3, 2, 1].map((stars) => (
          <Pressable
            key={stars}
            onPress={() => setStarFilter(stars)}
            style={[styles.chip, starFilter === stars && styles.chipActive]}
          >
            <Text style={[styles.chipText, starFilter === stars && styles.chipTextActive]}>
              {stars} ★
            </Text>
          </Pressable>
        ))}

        <Pressable
          onPress={() => setMediaOnly((v) => !v)}
          style={[styles.chip, mediaOnly && styles.chipActive]}
        >
          <Text style={[styles.chipText, mediaOnly && styles.chipTextActive]}>
            Có ảnh/video
          </Text>
        </Pressable>
      </ScrollView>

      {/* Reviews Content */}
      {isLoading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.emptyText}>Đang tải đánh giá…</Text>
        </View>
      ) : reviews.length === 0 ? (
        <Text style={styles.emptyText}>Chưa có đánh giá phù hợp.</Text>
      ) : (
        <View style={styles.reviewsList}>
          {reviews.map((r) => (
            <View key={r.id} style={styles.reviewItem}>
              {/* Stars & Meta */}
              <View style={styles.reviewHeader}>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((idx) => (
                    <Ionicons
                      key={idx}
                      name={idx <= r.stars ? 'star' : 'star-outline'}
                      size={14}
                      color="#EAB308"
                    />
                  ))}
                </View>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>Đã mua hàng</Text>
                <Text style={styles.metaDot}>·</Text>
                <Text style={styles.metaText}>{formatApiDate(r.time)}</Text>
              </View>

              {/* Tag pill if available */}
              {r.tag ? (
                <View style={styles.tagPill}>
                  <Text style={styles.tagText}>{REVIEW_TAG_LABELS[r.tag] || r.tag}</Text>
                </View>
              ) : null}

              {/* Title & Body */}
              {r.title ? <Text style={styles.reviewTitle}>{r.title}</Text> : null}
              <Text style={styles.reviewContent}>{r.content}</Text>

              {/* Photos */}
              {r.media.length > 0 ? (
                <View style={styles.mediaRow}>
                  {r.media.map((m, idx) => (
                    <RemoteImage
                      key={`${m.url}-${idx}`}
                      src={m.url}
                      style={styles.reviewImage}
                    />
                  ))}
                </View>
              ) : null}

              {/* Report button */}
              {(!session || session.role === 'Buyer') && (
                <Pressable
                  onPress={() => handleReport(r.id)}
                  style={styles.reportBtn}
                >
                  <Text style={styles.reportText}>Báo cáo đánh giá</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 4,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  chipTextActive: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
  },
  centerBox: {
    paddingVertical: 18,
    alignItems: 'center',
    gap: 8,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
    paddingVertical: 10,
  },
  reviewsList: {
    gap: 14,
    marginTop: 4,
  },
  reviewItem: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 12,
    gap: 6,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  metaDot: {
    color: colors.textMuted,
    fontSize: 12,
  },
  metaText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  tagPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.sm,
  },
  tagText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.primaryDark,
  },
  reviewTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  reviewContent: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  mediaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  reviewImage: {
    width: 60,
    height: 60,
    borderRadius: radius.sm,
    backgroundColor: '#F3F4F6',
  },
  reportBtn: {
    alignSelf: 'flex-start',
    paddingTop: 4,
  },
  reportText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMuted,
    textDecorationLine: 'underline',
  },
});
