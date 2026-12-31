import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Address } from '@/features/addresses/types/address';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { addressPoint } from '@/features/addresses/address-location';

type Props = {
  address: Address | null;
  onPressChange: () => void;
  isDeliveryNeeded: boolean;
  onPressRepair?: () => void;
};

export function CheckoutAddressCard({ address, onPressChange, isDeliveryNeeded, onPressRepair }: Props) {
  if (!isDeliveryNeeded) {
    return (
      <View style={styles.card}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Phương thức nhận hàng</Text>
          <View style={[styles.badge, styles.pickupBadge]}>
            <Text style={styles.badgeText}>Tất cả nhận tại cửa hàng</Text>
          </View>
        </View>
        <Text style={styles.hint}>
          Bạn đã chọn nhận hàng tại cửa hàng cho tất cả sản phẩm. Không cần địa chỉ giao tận nơi.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Địa chỉ nhận hàng</Text>
        <Pressable onPress={onPressChange} hitSlop={8}>
          <Text style={styles.changeAction}>{address ? 'Thay đổi' : 'Chọn địa chỉ'}</Text>
        </Pressable>
      </View>

      {address ? (
        <View style={styles.infoCol}>
          <View style={styles.recipientRow}>
            <Text style={styles.name}>{address.recipientName}</Text>
            <Text style={styles.phone}>({address.phone})</Text>
            {address.isDefault && (
              <View style={[styles.badge, styles.defaultBadge]}>
                <Text style={styles.defaultBadgeText}>Mặc định</Text>
              </View>
            )}
          </View>
          <Text style={styles.addressText} numberOfLines={2}>
            {address.address}
          </Text>
          {!addressPoint(address.latitude, address.longitude) && <View>
            <Text>Địa chỉ chưa có vị trí giao hàng nên chưa xác định được ETA. Hãy sửa địa chỉ và xác nhận vị trí, chọn địa chỉ khác hoặc nhận tại cửa hàng nếu có khung giờ hợp lệ.</Text>
            <Pressable onPress={onPressRepair ?? onPressChange}><Text style={styles.changeAction}>Sửa địa chỉ và xác nhận vị trí</Text></Pressable>
          </View>}
        </View>
      ) : (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>Chưa có địa chỉ nhận hàng được chọn.</Text>
          <Pressable style={styles.addButton} onPress={onPressChange}>
            <Text style={styles.addButtonText}>+ Chọn hoặc thêm địa chỉ</Text>
          </Pressable>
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
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  changeAction: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.primary,
  },
  infoCol: {
    gap: 4,
  },
  recipientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  phone: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  addressText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    lineHeight: 18,
  },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  defaultBadge: {
    backgroundColor: colors.primarySoft,
  },
  defaultBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.primary,
  },
  pickupBadge: {
    backgroundColor: '#E0F2FE',
  },
  badgeText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#0369A1',
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  emptyContainer: {
    paddingVertical: 8,
    gap: 8,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.danger,
  },
  addButton: {
    backgroundColor: colors.primarySoft,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.sm,
    alignSelf: 'flex-start',
  },
  addButtonText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primary,
  },
});
