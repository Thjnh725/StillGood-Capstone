import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { http } from '@/core/api/httpClient';
import { colors, fonts, radius } from '@/shared/theme/tokens';
import { Button } from '@/shared/ui/Button';
import { parsePickupCode } from '../pickupCode';
import { money } from '@/shared/utils/format';

interface VerifiedPickupOrder {
  quaHan?: boolean;
  maDonHang: number;
  tenNguoiNhan: string;
  sdtNguoiNhan: string;
  tongTien: number;
  trangThaiThanhToan: string;
  trangThaiDonHang: string;
  maXacNhan: string;
}

export function PickupScannerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [isFocused, setIsFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setIsFocused(true);
    return () => setIsFocused(false);
  }, []));
  const [permission, requestPermission, refreshPermission] = useCameraPermissions();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [scanPaused, setScanPaused] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const busy = useRef(false);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
      if (state === 'active') void refreshPermission();
    });
    return () => subscription.remove();
  }, [refreshPermission]);

  const [inputCode, setInputCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [verifiedOrder, setVerifiedOrder] = useState<VerifiedPickupOrder | null>(null);

  const handleVerify = async (codeToVerify?: string) => {
    if (busy.current || confirming) return;
    let parsed: ReturnType<typeof parsePickupCode>;
    try {
      parsed = parsePickupCode(codeToVerify ?? inputCode);
    } catch (error: any) {
      setScanPaused(true);
      setVerifiedOrder(null);
      Alert.alert('Mã không hợp lệ', error.message);
      return;
    }
    busy.current = true;
    setScanPaused(true);
    setVerifying(true);
    setVerifiedOrder(null);
    try {
      const payload = parsed.qrPayload ? { qrPayload: parsed.qrPayload } : { maXacNhan: parsed.maXacNhan };

      const res = await http.post<any>('/api/orders/pickup/verify', payload);
      const data = res.data;
      const verifiedOrderId = data?.maDonHang ?? data?.order?.maDonHang;

      if (!data || !Number.isInteger(verifiedOrderId) || verifiedOrderId <= 0) {
        throw new Error('Phản hồi kiểm tra đơn hàng không hợp lệ.');
      }
      setVerifiedOrder({
        maDonHang: verifiedOrderId,
          tenNguoiNhan: data.tenNguoiNhan || data.order?.tenNguoiNhan || 'Khách hàng',
          sdtNguoiNhan: data.sdtNguoiNhan || data.order?.sdtNguoiNhan || '',
          tongTien: data.tongTien || data.order?.tongTien || 0,
          trangThaiThanhToan: data.trangThaiThanhToan || data.order?.trangThaiThanhToan || 'UNPAID',
          trangThaiDonHang: data.trangThaiDonHang || data.order?.trangThaiDonHang || 'READY_FOR_PICKUP',
        maXacNhan: parsed.maXacNhan,
        quaHan: data.quaHan === true,
      });
    } catch (err: any) {
      Alert.alert('Mã không hợp lệ', err?.message || 'Không tìm thấy đơn hàng với mã nhận hàng này.');
    } finally {
      setVerifying(false);
      busy.current = false;
    }
  };

  const handleConfirmHandover = async () => {
    if (!verifiedOrder || busy.current) return;
    busy.current = true;
    setConfirming(true);
    try {
      await http.post(`/api/orders/${verifiedOrder.maDonHang}/pickup-confirm`, {
        maXacNhan: verifiedOrder.maXacNhan,
      });
      setVerifiedOrder(null);
      setInputCode('');

      Alert.alert(
        'Bàn giao thành công! 🎉',
        `Đơn hàng #${verifiedOrder.maDonHang} đã được hoàn tất và tiền hàng đã được ghi nhận vào Ví người bán.`,
        [
          {
            text: 'OK',
            onPress: () => {
              setVerifiedOrder(null);
              setInputCode('');
              router.replace('/(tabs)/orders');
            },
          },
        ],
      );
    } catch (err: any) {
      Alert.alert('Lỗi xác nhận bàn giao', err?.message || 'Không thể xác nhận lúc này.');
    } finally {
      setConfirming(false);
      busy.current = false;
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingBottom: insets.bottom }]}
    >
      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Only mount the camera while this screen is visible and active. */}
        <View style={styles.scannerHero}>
          <View style={styles.viewfinderBox}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
            {permission?.granted && isFocused && appActive && !scanPaused && !verifiedOrder && !cameraError ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => { if (!busy.current) void handleVerify(data); }}
                onMountError={() => setCameraError('Không mở được camera. Bạn có thể thử lại hoặc nhập mã bên dưới.')}
              />
            ) : (
              <>
                <Ionicons name="qr-code-outline" size={56} color="#087F45" />
                <Text style={styles.viewfinderHint}>
                  {cameraError || (verifying ? 'Đang kiểm tra mã…' : permission?.granted ? 'Camera đã tạm dừng' : 'Cho phép camera để quét QR đơn hàng của khách')}
                </Text>
                {!permission?.granted ? (
                  <Button label={permission?.canAskAgain === false ? 'Mở cài đặt' : 'Cho phép camera'} size="sm"
                    onPress={() => { void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission()); }} />
                ) : (
                  <Button label="Quét mã tiếp" size="sm" disabled={verifying || confirming}
                    onPress={() => { setCameraError(''); setScanPaused(false); setVerifiedOrder(null); }} />
                )}
              </>
            )}
          </View>
        </View>

        {/* Manual Input Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>Hoặc nhập mã nhận hàng 6 ký tự</Text>
          <Text style={styles.cardSub}>
            Khách hàng có thể cung cấp mã nhận hàng hiển thị trong chi tiết đơn hàng của họ trên ứng dụng StillGood.
          </Text>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.codeInput}
              placeholder="Nhập mã (VD: 8A3F29)"
              placeholderTextColor={colors.textLight}
              value={inputCode}
              onChangeText={(value) => { setInputCode(value); setVerifiedOrder(null); }}
              editable={!verifying && !confirming}
              onSubmitEditing={() => void handleVerify()}
              autoCapitalize="characters"
              autoCorrect={false}
            />
            <Button
              label={verifying ? '...' : 'Kiểm tra'}
              variant="primary"
              size="md"
              onPress={() => handleVerify()}
              loading={verifying}
              disabled={confirming}
            />
          </View>
        </View>

        {/* Verified Order Card */}
        {verifiedOrder && (
          <View style={styles.verifiedCard}>
            <View style={styles.verifiedHeader}>
              <Ionicons name="checkmark-circle" size={24} color="#087F45" />
              <View style={{ flex: 1 }}>
                <Text style={styles.verifiedTitle}>Khớp đơn hàng #{verifiedOrder.maDonHang}</Text>
                <Text style={styles.verifiedSub}>{verifiedOrder.quaHan ? 'Đơn đã quá hạn nhận — kiểm tra lại trước khi bàn giao' : 'Mã xác nhận hợp lệ · Sẵn sàng bàn giao'}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Khách nhận hàng:</Text>
              <Text style={styles.infoValue}>{verifiedOrder.tenNguoiNhan}</Text>
            </View>

            {verifiedOrder.sdtNguoiNhan ? (
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>Số điện thoại:</Text>
                <Text style={styles.infoValue}>{verifiedOrder.sdtNguoiNhan}</Text>
              </View>
            ) : null}

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Tổng tiền đơn:</Text>
              <Text style={[styles.infoValue, { color: colors.primary, fontFamily: fonts.bold }]}>
                {money(verifiedOrder.tongTien)}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Thanh toán:</Text>
              <View style={styles.paidBadge}>
                <Ionicons name="checkmark-done" size={13} color="#087F45" />
                <Text style={styles.paidText}>{verifiedOrder.trangThaiThanhToan}</Text>
              </View>
            </View>

            <Button
              label={confirming ? 'Đang hoàn tất...' : 'Xác nhận đã giao hàng cho khách'}
              variant="primary"
              size="lg"
              icon={<Ionicons name="checkbox-outline" size={20} color="#FFFFFF" />}
              onPress={handleConfirmHandover}
              loading={confirming}
              style={{ marginTop: 8 }}
            />
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  scannerHero: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  viewfinderBox: {
    width: 260,
    height: 260,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    padding: 20,
    gap: 10,
  },
  corner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: '#087F45',
  },
  topLeft: {
    top: 12,
    left: 12,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 6,
  },
  topRight: {
    top: 12,
    right: 12,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 6,
  },
  bottomLeft: {
    bottom: 12,
    left: 12,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 6,
  },
  bottomRight: {
    bottom: 12,
    right: 12,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 6,
  },
  viewfinderHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: radius.xl,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    gap: 10,
  },
  cardHeading: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  cardSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    lineHeight: 18,
  },
  inputRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  codeInput: {
    flex: 1,
    height: 46,
    backgroundColor: '#F1F5F9',
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.text,
    letterSpacing: 1.5,
  },
  verifiedCard: {
    backgroundColor: '#DCFCE7',
    borderRadius: radius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: '#86EFAC',
    gap: 12,
  },
  verifiedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  verifiedTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: '#087F45',
  },
  verifiedSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#166534',
  },
  divider: {
    height: 1,
    backgroundColor: '#86EFAC',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  infoLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#166534',
  },
  infoValue: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.text,
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  paidText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#087F45',
  },
});
