import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { money } from '@/shared/utils/format';

import type { BuyerWalletInfo, PaymentMethod } from '../types/checkout';

type Props = {
  paymentMethod: PaymentMethod;
  onChangePaymentMethod: (m: PaymentMethod) => void;
  allowedPayments: PaymentMethod[];
  paymentReason?: string | null;
  wallet?: BuyerWalletInfo | null;
  finalTotal: number;
};

export function CheckoutPaymentMethodSelector({
  paymentMethod,
  onChangePaymentMethod,
  allowedPayments,
  paymentReason,
  wallet,
  finalTotal,
}: Props) {
  const isCashAllowed = allowedPayments.includes('CASH');
  const isMomoAllowed = allowedPayments.includes('MOMO');
  const isWalletAllowed = allowedPayments.includes('WALLET');
  const isWalletVerified = wallet != null;
  const isWalletBalanceSufficient = isWalletVerified && (wallet?.soDu ?? 0) >= finalTotal;
  const isWalletUsable = isWalletAllowed && isWalletVerified && isWalletBalanceSufficient;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Phương thức thanh toán</Text>

      {/* Restriction Notice from Backend PaymentPolicy */}
      {paymentReason && (
        <View style={styles.alertBox}>
          <Text style={styles.alertIcon}>⚠️</Text>
          <Text style={styles.alertText}>{paymentReason}</Text>
        </View>
      )}

      <View style={styles.optionsList}>
        {/* CASH / COD */}
        <Pressable
          disabled={!isCashAllowed}
          style={[
            styles.optionCard,
            paymentMethod === 'CASH' && styles.optionCardActive,
            !isCashAllowed && styles.optionDisabled,
          ]}
          onPress={() => onChangePaymentMethod('CASH')}
        >
          <View style={styles.radioRow}>
            <View style={[styles.radioCircle, paymentMethod === 'CASH' && styles.radioCircleActive]}>
              {paymentMethod === 'CASH' && <View style={styles.radioDot} />}
            </View>
            <View style={styles.optionContent}>
              <View style={styles.optionHeader}>
                <Text style={[styles.optionTitle, !isCashAllowed && styles.textDisabled]}>
                  💵 Tiền mặt khi nhận hàng (COD)
                </Text>
                {!isCashAllowed && (
                  <View style={styles.disabledBadge}>
                    <Text style={styles.disabledBadgeText}>Không khả dụng</Text>
                  </View>
                )}
              </View>
              <Text style={styles.optionDesc}>
                {isCashAllowed
                  ? 'Thanh toán tiền mặt cho shipper hoặc nhân viên cửa hàng khi nhận đồ'
                  : 'Sản phẩm cận hạn hoặc giải cứu trong ngày bắt buộc thanh toán trước'}
              </Text>
            </View>
          </View>
        </Pressable>

        {/* MOMO */}
        <Pressable
          disabled={!isMomoAllowed}
          style={[
            styles.optionCard,
            paymentMethod === 'MOMO' && styles.optionCardActive,
            !isMomoAllowed && styles.optionDisabled,
          ]}
          onPress={() => onChangePaymentMethod('MOMO')}
        >
          <View style={styles.radioRow}>
            <View style={[styles.radioCircle, paymentMethod === 'MOMO' && styles.radioCircleActive]}>
              {paymentMethod === 'MOMO' && <View style={styles.radioDot} />}
            </View>
            <View style={styles.optionContent}>
              <View style={styles.optionHeader}>
                <Text style={styles.optionTitle}>👛 Ví điện tử MoMo</Text>
                <View style={styles.recommendedBadge}>
                  <Text style={styles.recommendedBadgeText}>Khuyên dùng</Text>
                </View>
              </View>
              <Text style={styles.optionDesc}>
                Thanh toán an toàn qua cổng MoMo (hỗ trợ Sandbox/Mô phỏng thử nghiệm)
              </Text>
            </View>
          </View>
        </Pressable>

        {/* WALLET */}
        <Pressable
          disabled={!isWalletUsable}
          style={[
            styles.optionCard,
            paymentMethod === 'WALLET' && styles.optionCardActive,
            !isWalletUsable && styles.optionDisabled,
          ]}
          onPress={() => onChangePaymentMethod('WALLET')}
        >
          <View style={styles.radioRow}>
            <View style={[styles.radioCircle, paymentMethod === 'WALLET' && styles.radioCircleActive]}>
              {paymentMethod === 'WALLET' && <View style={styles.radioDot} />}
            </View>
            <View style={styles.optionContent}>
              <View style={styles.optionHeader}>
                <Text style={[styles.optionTitle, !isWalletUsable && styles.textDisabled]}>
                  🌱 Ví StillGood
                </Text>
                {wallet ? (
                  !isWalletBalanceSufficient ? (
                    <View style={styles.disabledBadge}>
                      <Text style={styles.disabledBadgeText}>Số dư không đủ</Text>
                    </View>
                  ) : (
                    <Text style={styles.walletBalance}>Số dư: {money(wallet.soDu)}</Text>
                  )
                ) : (
                  <View style={styles.disabledBadge}>
                    <Text style={styles.disabledBadgeText}>Chưa xác minh</Text>
                  </View>
                )}
              </View>
              <Text style={styles.optionDesc}>
                {wallet
                  ? isWalletBalanceSufficient
                    ? `Khấu trừ trực tiếp từ số dư ví (${money(wallet.soDu)})`
                    : `Số dư ví (${money(wallet.soDu)}) không đủ để thanh toán ${money(finalTotal)}`
                  : 'Không thể xác minh số dư Ví StillGood từ hệ thống'}
              </Text>
            </View>
          </View>
        </Pressable>
      </View>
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
    fontSize: 15,
    color: colors.text,
  },
  alertBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#FEF3C7',
    padding: 10,
    borderRadius: radius.sm,
    alignItems: 'flex-start',
  },
  alertIcon: {
    fontSize: 14,
  },
  alertText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
  },
  optionsList: {
    gap: 10,
  },
  optionCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    padding: 12,
    backgroundColor: colors.bg,
  },
  optionCardActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  optionDisabled: {
    opacity: 0.55,
    backgroundColor: '#F3F4F6',
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioCircleActive: {
    borderColor: colors.primary,
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  optionContent: {
    flex: 1,
    gap: 4,
  },
  optionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  optionTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.text,
  },
  textDisabled: {
    color: colors.textMuted,
  },
  optionDesc: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 16,
  },
  disabledBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  disabledBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.danger,
  },
  recommendedBadge: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  recommendedBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#15803D',
  },
  noticeBadge: {
    backgroundColor: '#E0E7FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  noticeBadgeText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: '#4338CA',
  },
  walletBalance: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.primary,
  },
});
