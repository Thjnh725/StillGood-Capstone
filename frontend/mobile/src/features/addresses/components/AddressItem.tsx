import { Ionicons } from '@expo/vector-icons';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';

import type { Address } from '../types/address';

interface Props {
  address: Address;
  onEdit: (address: Address) => void;
  onSetDefault: (address: Address) => void;
  onDelete: (address: Address) => void;
  isSettingDefault?: boolean;
  isDeleting?: boolean;
}

export function AddressItem({
  address,
  onEdit,
  onSetDefault,
  onDelete,
  isSettingDefault,
  isDeleting,
}: Props) {
  const confirmDelete = () => {
    Alert.alert(
      'Xóa địa chỉ',
      `Bạn có chắc chắn muốn xóa địa chỉ của "${address.recipientName}" không?`,
      [
        { text: 'Hủy', style: 'cancel' },
        { text: 'Xóa', style: 'destructive', onPress: () => onDelete(address) },
      ],
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.iconCircle}>
          <Ionicons name="location-outline" size={20} color={colors.primary} />
        </View>
        <View style={styles.headerInfo}>
          <View style={styles.nameRow}>
            <Text style={styles.name}>{address.recipientName}</Text>
            <Text style={styles.separator}>·</Text>
            <Text style={styles.phone}>{address.phone}</Text>
            {address.isDefault ? (
              <View style={styles.defaultBadge}>
                <Text style={styles.defaultText}>Mặc định</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.addressText}>{address.address}</Text>
        </View>
      </View>

      <View style={styles.actionRow}>
        <View style={styles.leftActions}>
          {!address.isDefault ? (
            <Pressable
              disabled={isSettingDefault || isDeleting}
              onPress={() => onSetDefault(address)}
              style={styles.textBtn}
            >
              <Text style={styles.setDefaultText}>
                {isSettingDefault ? 'Đang cập nhật…' : 'Đặt làm mặc định'}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.rightActions}>
          <Pressable
            disabled={isSettingDefault || isDeleting}
            onPress={() => onEdit(address)}
            style={styles.actionIconBtn}
            accessibilityLabel="Chỉnh sửa địa chỉ"
          >
            <Ionicons name="create-outline" size={18} color={colors.textMuted} />
          </Pressable>
          <Pressable
            disabled={isSettingDefault || isDeleting}
            onPress={confirmDelete}
            style={styles.actionIconBtn}
            accessibilityLabel="Xóa địa chỉ"
          >
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  topRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.primaryTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  headerInfo: {
    flex: 1,
    gap: 4,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  name: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  separator: {
    color: colors.textMuted,
  },
  phone: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
  },
  defaultBadge: {
    backgroundColor: colors.primaryTint,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  defaultText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.primary,
  },
  addressText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.text,
    lineHeight: 20,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: 10,
  },
  leftActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  textBtn: {
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  setDefaultText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.primary,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionIconBtn: {
    padding: 6,
  },
});
