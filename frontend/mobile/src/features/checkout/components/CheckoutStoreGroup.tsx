import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import type { CartLine } from '@/features/cart/types/cart';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { ExpiryBadge } from '@/shared/ui/ExpiryBadge';
import { RemoteImage } from '@/shared/ui/RemoteImage';
import { money } from '@/shared/utils/format';
import { formatApiDateTime } from '@/shared/utils/datetime';
import type { FulfillmentOption } from '../types/checkout';

import type {
  AvailableVoucher,
  DeliveryService,
  FulfillmentMethod,
  PickupSlotItem,
  ShippingFeeQuote,
  VoucherPart,
} from '../types/checkout';

type Props = {
  storeId: number;
  storeName: string;
  lines: CartLine[];
  fulfillment: FulfillmentMethod;
  onChangeFulfillment: (val: FulfillmentMethod) => void;
  service: DeliveryService;
  onChangeService: (val: DeliveryService) => void;
  shippingQuote?: ShippingFeeQuote | null;
  shippingLoading?: boolean;
  shippingError?: string | null;
  selectedDate: string;
  onChangeDate: (date: string) => void;
  pickupSlots: PickupSlotItem[];
  selectedSlotId?: number | null;
  onSelectSlot: (slotId: number) => void;
  pickupLoading?: boolean;
  fulfillmentOptions?: FulfillmentOption[];
  fulfillmentLoading?: boolean;
  fulfillmentMode?: string;
  pickupError?: string;
  onRetryPickup: () => void;
  dateOptions: readonly { label: string; value: string }[];
  storeVoucherCode: string;
  onChangeStoreVoucherCode: (code: string) => void;
  storeVoucherPart?: VoucherPart | null;
  availableStoreVouchers: AvailableVoucher[];
  storeNote: string;
  onChangeStoreNote: (note: string) => void;
};

export function CheckoutStoreGroup({
  storeName,
  lines,
  fulfillment,
  onChangeFulfillment,
  service,
  onChangeService,
  shippingQuote,
  shippingLoading,
  shippingError,
  selectedDate,
  onChangeDate,
  pickupSlots,
  selectedSlotId,
  onSelectSlot,
  pickupLoading,
  fulfillmentOptions = [],
  fulfillmentLoading = false,
  fulfillmentMode,
  pickupError,
  onRetryPickup,
  dateOptions,
  storeVoucherCode,
  onChangeStoreVoucherCode,
  storeVoucherPart,
  availableStoreVouchers,
  storeNote,
  onChangeStoreNote,
}: Props) {


  return (
    <View style={styles.groupCard}>
      {/* Store Header */}
      <View style={styles.storeHeader}>
        <Text style={styles.storeIcon}>🏪</Text>
        <Text style={styles.storeName}>{storeName}</Text>
      </View>

      {/* Items List */}
      <View style={styles.linesList}>
        {lines.map((l) => (
          <View key={l.lotId} style={styles.lineRow}>
            <RemoteImage src={l.image} style={styles.lineThumb} />
            <View style={styles.lineInfo}>
              <Text numberOfLines={2} style={styles.lineName}>
                {l.name}
              </Text>
              <ExpiryBadge expiry={l.expiry} />
              <View style={styles.linePriceRow}>
                <Text style={styles.linePrice}>{money(l.price)}</Text>
                <Text style={styles.lineQty}>x{l.quantity}</Text>
                <Text style={styles.lineSubtotal}>{money(l.price * l.quantity)}</Text>
              </View>
            </View>
          </View>
        ))}
      </View>

      {/* Fulfillment Mode Toggle */}
      <View style={styles.sectionDivider} />
      <Text style={styles.sectionLabel}>Phương thức nhận</Text>
      <View style={styles.segmentedRow}>
        <Pressable
          style={[styles.segmentBtn, fulfillment === 'DELIVERY' && styles.segmentBtnActive]}
          onPress={() => onChangeFulfillment('DELIVERY')}
        >
          <Text style={[styles.segmentText, fulfillment === 'DELIVERY' && styles.segmentTextActive]}>
            🚚 Giao tận nơi
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segmentBtn, fulfillment === 'STORE_PICKUP' && styles.segmentBtnActive]}
          onPress={() => onChangeFulfillment('STORE_PICKUP')}
        >
          <Text style={[styles.segmentText, fulfillment === 'STORE_PICKUP' && styles.segmentTextActive]}>
            🏬 Nhận tại quán
          </Text>
        </Pressable>
      </View>

      {/* Fulfillment Options */}
      {fulfillment === 'DELIVERY' ? (
        <View style={styles.deliveryBox}>
          <Text style={styles.subLabel}>Dịch vụ vận chuyển:</Text>
          <View style={styles.serviceRow}>
            <Pressable
              style={[styles.serviceOption, service === 'STANDARD' && styles.serviceOptionActive]}
              disabled={fulfillmentLoading || !fulfillmentOptions.some(o => o.method === 'STANDARD' && (o.enforced === false || o.canSelect))}
              onPress={() => onChangeService('STANDARD')}
            >
              <Text style={[styles.serviceTitle, service === 'STANDARD' && styles.serviceTitleActive]}>
                Tiêu chuẩn
              </Text>
              <Text style={styles.serviceDesc}>Theo đánh giá từ máy chủ</Text>
            </Pressable>

            <Pressable
              style={[styles.serviceOption, service === 'EXPRESS' && styles.serviceOptionActive]}
              disabled={fulfillmentLoading || !fulfillmentOptions.some(o => o.method === 'EXPRESS' && (o.enforced === false || o.canSelect))}
              onPress={() => onChangeService('EXPRESS')}
            >
              <Text style={[styles.serviceTitle, service === 'EXPRESS' && styles.serviceTitleActive]}>
                Hỏa tốc
              </Text>
              <Text style={styles.serviceDesc}>Theo đánh giá từ máy chủ</Text>
            </Pressable>
          </View>

          {/* Shipping Fee Display */}
          <View style={styles.shippingFeeContainer}>
            {shippingLoading ? (
              <View style={styles.rowAlign}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={styles.feeCalculating}>Đang tính phí vận chuyển từ máy chủ...</Text>
              </View>
            ) : shippingError ? (
              <Text style={styles.feeError}>{shippingError}</Text>
            ) : shippingQuote ? (
              <View style={styles.quoteRow}>
                <View>
                  <Text style={styles.quoteTitle}>
                    Phí vận chuyển ({shippingQuote.khoangCachKm} km):
                  </Text>
                  <Text style={styles.quoteDesc}>
                    {service === 'EXPRESS' ? 'Dịch vụ hỏa tốc' : 'Dịch vụ tiêu chuẩn'}
                  </Text>
                </View>
                <Text style={styles.quoteFee}>{money(shippingQuote.phiVanChuyen)}</Text>
              </View>
            ) : (
              <Text style={styles.feeHint}>Chọn địa chỉ giao hàng để tính phí vận chuyển.</Text>
            )}
          </View>
        </View>
      ) : (
        <View style={styles.pickupBox}>
          <Text style={styles.subLabel}>Chọn ngày đến nhận:</Text>
          <View style={styles.dateRow}>
            {dateOptions.map((opt) => (
              <Pressable
                key={opt.value}
                style={[styles.dateChip, selectedDate === opt.value && styles.dateChipActive]}
                onPress={() => onChangeDate(opt.value)}
              >
                <Text style={[styles.dateText, selectedDate === opt.value && styles.dateTextActive]}>
                  {opt.label}
                </Text>
                <Text style={[styles.dateSub, selectedDate === opt.value && styles.dateSubActive]}>
                  {opt.value.split('-').slice(1).reverse().join('/')}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.subLabel, { marginTop: 8 }]}>Chọn khung giờ:</Text>
          {pickupLoading ? (
            <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: 8 }} />
          ) : pickupError ? (
            <View><Text accessibilityRole="alert" style={styles.emptySlots}>{pickupError}</Text>
              <Pressable onPress={onRetryPickup}><Text>Thử lại</Text></Pressable></View>
          ) : pickupSlots.length === 0 ? (
            <Text style={styles.emptySlots}>
              Không có khung giờ nhận khả dụng vào ngày này. Vui lòng chọn ngày khác hoặc chọn giao tận nơi.
            </Text>
          ) : (
            <View style={styles.slotsGrid}>
              {pickupSlots.map((s) => {
                const isSelected = selectedSlotId === s.maKhungGio;
                return (
                  <Pressable
                    key={s.maKhungGio}
                    style={[
                      styles.slotChip,
                      isSelected && styles.slotChipActive,
                    ]}
                    onPress={() => onSelectSlot(s.maKhungGio)}
                  >
                    <Text
                      style={[
                        styles.slotTime,
                        isSelected && styles.slotTimeActive,
                      ]}
                    >
                      {s.gioBatDau} - {s.gioKetThuc}
                    </Text>

                  </Pressable>
                );
              })}
            </View>
          )}
          <Text style={styles.pickupFreeshipHint}>🎁 Miễn phí vận chuyển khi nhận tại cửa hàng</Text>
        </View>
      )}

      {/* Store Voucher */}
      <View accessibilityLiveRegion="polite">
        {!fulfillmentOptions.some(o => o.method !== 'STORE_PICKUP' && o.canSelect)
          && fulfillmentOptions.some(o => o.method === 'STORE_PICKUP' && o.canSelect)
          && <Text>Bạn có thể chủ động chọn nhận tại cửa hàng.</Text>}
        {fulfillmentMode && fulfillmentMode !== 'ENFORCE' && <Text>Kiểm tra HSD/ETA mới chưa bắt buộc cho toàn bộ giỏ. Checkout dùng kiểm tra hiện hành; phí và thời gian giao là ước tính.</Text>}
        {fulfillmentLoading && <Text>Đang cập nhật điều kiện nhận hàng…</Text>}
        {fulfillmentOptions.map(option => <View key={option.method} style={{ paddingVertical: 8 }}>
          <Text style={styles.subLabel}>{option.method === 'STANDARD' ? 'Tiêu chuẩn' : option.method === 'EXPRESS' ? 'Hỏa tốc' : 'Nhận tại cửa hàng'}{option.recommended ? ' · Đề xuất' : ''}</Text>
          <Text>{option.enforced === false ? 'Tham khảo HSD/ETA · ' : ''}{option.status === 'ELIGIBLE' ? 'Đủ điều kiện' : option.status === 'CAUTION' ? 'Cần lưu ý' : option.status === 'INELIGIBLE' ? 'Không đủ điều kiện' : 'Chưa thể xác nhận'} · {option.payableFee == null ? 'Chưa xác định phí' : money(option.payableFee)}</Text>
          {option.etaFrom && option.etaTo && <Text>{formatApiDateTime(option.etaFrom)} – {formatApiDateTime(option.etaTo)}{option.etaSource === 'INTERNAL_ESTIMATE' ? ' · Ước tính nội bộ' : ' · Khung giờ cửa hàng'}</Text>}
          {[...new Set(option.reasons.map(reason => reason.message))].map(message => <Text key={message} style={styles.feeHint}>{message}</Text>)}
        </View>)}
      </View>
      <View style={styles.sectionDivider} />
      <Text style={styles.sectionLabel}>Mã giảm giá cửa hàng</Text>
      <View style={styles.voucherInputRow}>
        <TextInput
          placeholder="Nhập mã voucher của shop..."
          placeholderTextColor={colors.textMuted}
          value={storeVoucherCode}
          onChangeText={onChangeStoreVoucherCode}
          autoCapitalize="characters"
          style={styles.voucherInput}
        />
        {storeVoucherCode ? (
          <Pressable onPress={() => onChangeStoreVoucherCode('')} hitSlop={8}>
            <Text style={styles.clearVoucher}>Xóa</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Available store vouchers chips */}
      {availableStoreVouchers.length > 0 && (
        <View style={styles.voucherChipsRow}>
          {availableStoreVouchers.slice(0, 3).map((v) => (
            <Pressable
              key={v.ma}
              style={[styles.vChip, storeVoucherCode === v.ma && styles.vChipActive]}
              onPress={() => onChangeStoreVoucherCode(v.ma)}
            >
              <Text style={[styles.vChipText, storeVoucherCode === v.ma && styles.vChipTextActive]}>
                {v.ma} (-{v.loaiGiam === 'PHAN_TRAM' ? `${v.giaTri}%` : money(v.giaTri)})
              </Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Voucher Status Banner */}
      {storeVoucherPart && (
        <View style={[styles.voucherStatus, storeVoucherPart.hopLe ? styles.vValid : styles.vInvalid]}>
          <Text style={styles.vStatusText}>
            {storeVoucherPart.hopLe
              ? `Đã áp dụng: giảm ${money(storeVoucherPart.soTienGiam)}`
              : `Mã không hợp lệ: ${storeVoucherPart.lyDo || 'Không đủ điều kiện'}`}
          </Text>
        </View>
      )}

      {/* Store Note */}
      <View style={styles.sectionDivider} />
      <Text style={styles.sectionLabel}>Lời nhắn cho cửa hàng</Text>
      <TextInput
        placeholder="Lưu ý đóng gói, thời gian..."
        placeholderTextColor={colors.textMuted}
        value={storeNote}
        onChangeText={onChangeStoreNote}
        maxLength={200}
        style={styles.noteInput}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  groupCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 12,
  },
  storeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  storeIcon: {
    fontSize: 18,
  },
  storeName: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
  },
  linesList: {
    gap: 12,
  },
  lineRow: {
    flexDirection: 'row',
    gap: 12,
  },
  lineThumb: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
  },
  lineInfo: {
    flex: 1,
    gap: 4,
  },
  lineName: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
  },
  linePriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  linePrice: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  lineQty: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  lineSubtotal: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primary,
    marginLeft: 'auto',
  },
  sectionDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginVertical: 4,
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  segmentedRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.bg,
  },
  segmentBtnActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  segmentText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textMuted,
  },
  segmentTextActive: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  deliveryBox: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: 12,
    gap: 10,
  },
  subLabel: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textMuted,
  },
  serviceRow: {
    flexDirection: 'row',
    gap: 8,
  },
  serviceOption: {
    flex: 1,
    padding: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  serviceOptionActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  serviceTitle: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  serviceTitleActive: {
    color: colors.primary,
  },
  serviceDesc: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  shippingFeeContainer: {
    marginTop: 4,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  rowAlign: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  feeCalculating: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.primary,
  },
  feeError: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.danger,
  },
  feeHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  quoteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  quoteTitle: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  quoteDesc: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  quoteFee: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primary,
  },
  pickupBox: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: 12,
    gap: 8,
  },
  dateRow: {
    flexDirection: 'row',
    gap: 8,
  },
  dateChip: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  dateChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  dateText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  dateTextActive: {
    color: colors.primary,
    fontFamily: fonts.bold,
  },
  dateSub: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  dateSubActive: {
    color: colors.primary,
  },
  emptySlots: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.danger,
    marginVertical: 4,
  },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChip: {
    width: '48%',
    padding: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  slotChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  slotChipDisabled: {
    opacity: 0.5,
    backgroundColor: '#F3F4F6',
  },
  slotTime: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.text,
  },
  slotTimeActive: {
    color: colors.primary,
  },
  slotTimeDisabled: {
    color: colors.textMuted,
  },
  slotSeats: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  slotSeatsActive: {
    color: colors.primary,
  },
  slotSeatsDisabled: {
    color: colors.textMuted,
  },
  pickupFreeshipHint: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.primary,
    marginTop: 4,
  },
  voucherInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    backgroundColor: colors.bg,
  },
  voucherInput: {
    flex: 1,
    height: 40,
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.text,
  },
  clearVoucher: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.danger,
    marginLeft: 8,
  },
  voucherChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  vChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  vChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary,
  },
  vChipText: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: colors.textMuted,
  },
  vChipTextActive: {
    color: colors.primary,
  },
  voucherStatus: {
    padding: 8,
    borderRadius: radius.sm,
  },
  vValid: {
    backgroundColor: '#DCFCE7',
  },
  vInvalid: {
    backgroundColor: '#FEE2E2',
  },
  vStatusText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.text,
  },
  noteInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.text,
    backgroundColor: colors.bg,
  },
});
