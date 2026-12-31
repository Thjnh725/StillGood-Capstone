import { StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { money } from '@/shared/utils/format';

type Props = {
  itemsTotal: number;
  shippingTotal: number;
  sellerDiscount: number;
  platformDiscount: number;
  freeshipDiscount: number;
  finalTotal: number;
  onSubmit: () => void;
  submitting: boolean;
  disabled: boolean;
  disabledReason?: string | null;
};

export function CheckoutSummaryFooter({
  itemsTotal,
  shippingTotal,
  sellerDiscount,
  platformDiscount,
  freeshipDiscount,
  finalTotal,
  onSubmit,
  submitting,
  disabled,
  disabledReason,
}: Props) {
  const totalDiscount = sellerDiscount + platformDiscount + freeshipDiscount;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Chi tiết thanh toán</Text>

      <View style={styles.row}>
        <Text style={styles.label}>Tổng tiền hàng</Text>
        <Text style={styles.val}>{money(itemsTotal)}</Text>
      </View>

      <View style={styles.row}>
        <Text style={styles.label}>Tổng phí vận chuyển</Text>
        <Text style={styles.val}>{money(shippingTotal)}</Text>
      </View>

      {sellerDiscount > 0 && (
        <View style={styles.row}>
          <Text style={styles.discountLabel}>Giảm giá cửa hàng</Text>
          <Text style={styles.discountVal}>-{money(sellerDiscount)}</Text>
        </View>
      )}

      {platformDiscount > 0 && (
        <View style={styles.row}>
          <Text style={styles.discountLabel}>Giảm giá sàn StillGood</Text>
          <Text style={styles.discountVal}>-{money(platformDiscount)}</Text>
        </View>
      )}

      {freeshipDiscount > 0 && (
        <View style={styles.row}>
          <Text style={styles.discountLabel}>Giảm phí vận chuyển (Freeship)</Text>
          <Text style={styles.discountVal}>-{money(freeshipDiscount)}</Text>
        </View>
      )}

      {totalDiscount > 0 && (
        <View style={[styles.row, styles.totalDiscountRow]}>
          <Text style={styles.totalDiscountLabel}>Tổng cộng giảm giá</Text>
          <Text style={styles.totalDiscountVal}>-{money(totalDiscount)}</Text>
        </View>
      )}

      <View style={styles.divider} />

      <View style={styles.row}>
        <Text style={styles.finalLabel}>Tổng thanh toán</Text>
        <Text style={styles.finalVal}>{money(finalTotal)}</Text>
      </View>

      {disabledReason ? (
        <View style={styles.disabledAlert}>
          <Text style={styles.disabledAlertText}>⚠️ {disabledReason}</Text>
        </View>
      ) : null}

      <Text style={styles.serverNote}>
        Tổng tiền cuối cùng do máy chủ tính lại để đảm bảo đúng giá và số lượng tồn kho.
      </Text>

      <Button
        label={submitting ? 'Đang xử lý đặt hàng...' : `Đặt hàng (${money(finalTotal)})`}
        onPress={onSubmit}
        loading={submitting}
        disabled={disabled || submitting}
      />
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
  title: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  val: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  discountLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#15803D',
  },
  discountVal: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#15803D',
  },
  totalDiscountRow: {
    paddingTop: 4,
  },
  totalDiscountLabel: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#15803D',
  },
  totalDiscountVal: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#15803D',
  },
  divider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  finalLabel: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  finalVal: {
    fontFamily: fonts.black,
    fontSize: 18,
    color: colors.primary,
  },
  disabledAlert: {
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: radius.sm,
  },
  disabledAlertText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#B45309',
  },
  serverNote: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
  },
});
