import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, fonts } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { TextField } from '@/shared/ui/TextField';

import { addressSchema, type AddressFormData } from '../schemas/addressSchema';
import type { Address, AddressInput } from '../types/address';
import { addressPoint, unchangedAddressPoint, searchAddressLocations, type AddressPoint } from '../address-location';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSubmit: (data: AddressInput) => Promise<void>;
  initialAddress?: Address | null;
  isSubmitting?: boolean;
}

export function AddressFormModal(props: Props) {
  // Reopening or switching addresses starts a fresh form, without effect-driven resets.
  return props.visible ? <AddressFormModalContent key={JSON.stringify(props.initialAddress ?? null)} {...props} /> : null;
}

function AddressFormModalContent({
  visible,
  onClose,
  onSubmit,
  initialAddress,
  isSubmitting,
}: Props) {
  const insets = useSafeAreaInsets();
  const isEditing = !!initialAddress;
  const [point, setPoint] = useState<AddressPoint | null>(() => addressPoint(initialAddress?.latitude, initialAddress?.longitude));
  const [results, setResults] = useState<{ label: string; point: AddressPoint }[]>([]);
  const [locationError, setLocationError] = useState('');
  const [locating, setLocating] = useState(false);
  const revision = useRef(0);
  const [pointAddress, setPointAddress] = useState(initialAddress?.address ?? '');

  const {
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<AddressFormData>({
    resolver: zodResolver(addressSchema),
    defaultValues: {
      recipientName: initialAddress?.recipientName ?? '',
      phone: initialAddress?.phone ?? '',
      address: initialAddress?.address ?? '',
      isDefault: initialAddress?.isDefault ?? false,
    },
  });

  useEffect(() => () => { revision.current++; }, []);

  async function findLocation() {
    const query = getValues('address');
    const requestRevision = ++revision.current;
    setLocating(true); setLocationError(''); setResults([]);
    try {
      const found = await searchAddressLocations(query);
      if (revision.current !== requestRevision || getValues('address') !== query) return;
      setResults(found);
      if (!found.length) setLocationError('Chưa tìm được vị trí. Bổ sung số nhà, đường và tỉnh/thành phố rồi tìm lại, hoặc chọn địa chỉ khác.');
    } catch (e) { if (revision.current === requestRevision) setLocationError(e instanceof Error ? e.message : 'Không tìm được vị trí.'); }
    finally { if (revision.current === requestRevision) setLocating(false); }
  }

  const onValidSubmit = async (values: AddressFormData) => {
    try { await onSubmit({
      diaChi: values.address,
      tenNguoiNhan: values.recipientName,
      sdt: values.phone,
      macDinh: values.isDefault,
      kinhDo: unchangedAddressPoint(pointAddress, values.address, point)?.longitude ?? null,
      viDo: unchangedAddressPoint(pointAddress, values.address, point)?.latitude ?? null,
    }); onClose(); }
    catch (e) { setLocationError(e instanceof Error ? e.message : 'Không lưu được địa chỉ. Vui lòng thử lại.'); }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.overlay, { paddingTop: insets.top }]}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {isEditing ? 'Sửa địa chỉ nhận hàng' : 'Thêm địa chỉ mới'}
            </Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={styles.closeBtn}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.form}
            keyboardShouldPersistTaps="handled"
          >
            <Controller
              control={control}
              name="recipientName"
              render={({ field: { value, onChange, onBlur } }) => (
                <TextField
                  label="Tên người nhận *"
                  placeholder="Ví dụ: Nguyễn Văn A"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.recipientName?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="phone"
              render={({ field: { value, onChange, onBlur } }) => (
                <TextField
                  label="Số điện thoại *"
                  placeholder="Ví dụ: 0912345678"
                  keyboardType="phone-pad"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  error={errors.phone?.message}
                />
              )}
            />

            <Controller
              control={control}
              name="address"
              render={({ field: { value, onChange, onBlur } }) => (
                <TextField
                  label="Địa chỉ chi tiết *"
                  placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố"
                  multiline
                  numberOfLines={3}
                  value={value}
                  onChangeText={(text) => { onChange(text); revision.current++; setPoint(null); setResults([]); setLocationError(''); setLocating(false); }}
                  onBlur={onBlur}
                  error={errors.address?.message}
                />
              )}
            />

            <Text>{point ? 'Đã có vị trí được chọn cho địa chỉ này.' : 'Chưa có vị trí giao hàng. Các phương thức cần ETA có thể chưa chọn được; hãy tìm và xác nhận vị trí.'}</Text>
            <Button label={locating ? 'Đang tìm vị trí…' : 'Tìm vị trí theo địa chỉ'} onPress={() => void findLocation()} disabled={locating || isSubmitting} />
            {!!locationError && <Text accessibilityRole="alert">{locationError}</Text>}
            {results.map((result, i) => <Pressable key={i} style={{ paddingVertical: 12 }} onPress={() => {
              setPointAddress(getValues('address')); setPoint(result.point); setResults([]);
            }}><Text>Chọn vị trí: {result.label}</Text></Pressable>)}
            <Controller
              control={control}
              name="isDefault"
              render={({ field: { value, onChange } }) => (
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.switchLabel}>Đặt làm địa chỉ mặc định</Text>
                    <Text style={styles.switchSub}>
                      Sử dụng cho các đơn hàng tiếp theo
                    </Text>
                  </View>
                  <Switch
                    value={value}
                    onValueChange={onChange}
                    trackColor={{ false: colors.borderStrong, true: colors.primary }}
                    thumbColor="#fff"
                  />
                </View>
              )}
            />

            <View style={styles.buttonRow}>
              <Button
                label={isEditing ? 'Lưu thay đổi' : 'Thêm địa chỉ'}
                onPress={handleSubmit(onValidSubmit)}
                loading={isSubmitting}
              />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 16,
    paddingBottom: 24,
    maxHeight: '85%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.text,
  },
  closeBtn: {
    fontSize: 18,
    color: colors.textMuted,
    padding: 4,
  },
  form: {
    padding: 20,
    gap: 14,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    marginTop: 4,
  },
  switchLabel: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
  },
  switchSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
  },
  buttonRow: {
    marginTop: 10,
  },
});
