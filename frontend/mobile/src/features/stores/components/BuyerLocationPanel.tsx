import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useSessionStore } from '@/core/auth/sessionStore';
import { useAddresses } from '@/features/addresses/hooks/useAddresses';
import { colors, fonts, radius } from '@/shared/theme/tokens';

import {
  Coordinates,
  parseCoordinates,
  POPULAR_LOCATIONS,
} from '../utils/distance';

export interface LocationOrigin {
  id: string;
  label: string;
  coords: Coordinates;
  isCurrent?: boolean;
}

interface BuyerLocationPanelProps {
  selectedOrigin: LocationOrigin | null;
  onSelectOrigin: (origin: LocationOrigin | null) => void;
}

export function BuyerLocationPanel({
  selectedOrigin,
  onSelectOrigin,
}: BuyerLocationPanelProps) {
  const router = useRouter();
  const session = useSessionStore((s) => s.session);
  const addressesQuery = useAddresses();
  const savedAddresses = addressesQuery.data ?? [];

  const [modalVisible, setModalVisible] = useState(false);
  const [locating, setLocating] = useState(false);

  // Xử lý lấy vị trí hiện tại
  const handleLocateCurrent = async () => {
    setLocating(true);
    try {
      // Thử dùng HTML5 Geolocation nếu có trong môi trường
      if (typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setLocating(false);
            onSelectOrigin({
              id: 'current',
              label: 'Vị trí hiện tại (GPS)',
              coords: {
                latitude: pos.coords.latitude,
                longitude: pos.coords.longitude,
              },
              isCurrent: true,
            });
          },
          () => {
            // Fallback sang toạ độ trung tâm TP.HCM nếu máy ảo chưa cấp GPS
            setLocating(false);
            onSelectOrigin({
              id: 'current',
              label: 'Vị trí hiện tại (TP. Hồ Chí Minh)',
              coords: { latitude: 10.775832, longitude: 106.697928 },
              isCurrent: true,
            });
          },
          { timeout: 6000, enableHighAccuracy: true },
        );
      } else {
        setLocating(false);
        onSelectOrigin({
          id: 'current',
          label: 'Vị trí hiện tại (TP. Hồ Chí Minh)',
          coords: { latitude: 10.775832, longitude: 106.697928 },
          isCurrent: true,
        });
      }
    } catch {
      setLocating(false);
      onSelectOrigin({
        id: 'current',
        label: 'Vị trí hiện tại (TP. Hồ Chí Minh)',
        coords: { latitude: 10.775832, longitude: 106.697928 },
        isCurrent: true,
      });
    }
  };

  return (
    <View style={styles.card}>
      {/* 1. Header: Icon + Title + Subtitle */}
      <View style={styles.headRow}>
        <View style={styles.iconCircle}>
          <Ionicons name="location-sharp" size={20} color={colors.primary} />
        </View>
        <View style={styles.headTextContainer}>
          <Text style={styles.title}>Tìm cửa hàng gần bạn</Text>
          <Text style={styles.subtitle}>
            Chọn địa chỉ để xem khoảng cách và sắp xếp cửa hàng theo độ gần.
          </Text>
        </View>
      </View>

      {/* 2. Controls Section */}
      <View style={styles.controls}>
        <Text style={styles.fieldLabel}>Địa chỉ của bạn</Text>

        {/* Dropdown Selector */}
        <Pressable
          style={styles.dropdown}
          onPress={() => setModalVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Chọn địa chỉ"
        >
          <Text
            style={[
              styles.dropdownText,
              !selectedOrigin && styles.dropdownPlaceholder,
            ]}
            numberOfLines={1}
          >
            {selectedOrigin ? selectedOrigin.label : 'Chọn vị trí để tính khoảng cách'}
          </Text>
          <Ionicons name="chevron-down" size={18} color={colors.textMuted} />
        </Pressable>

        {/* Action Button 1: Dùng vị trí hiện tại */}
        <Pressable
          style={[styles.btn, styles.btnPrimary]}
          onPress={handleLocateCurrent}
          disabled={locating}
          accessibilityRole="button"
        >
          {locating ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="locate-outline" size={18} color="#FFFFFF" />
          )}
          <Text style={styles.btnPrimaryText}>
            {locating ? 'Đang xác định vị trí…' : 'Dùng vị trí hiện tại'}
          </Text>
        </Pressable>

        {/* Action Button 2: Đăng nhập để chọn địa chỉ / Thêm địa chỉ mới */}
        {!session ? (
          <Pressable
            style={[styles.btn, styles.btnOutline]}
            onPress={() => router.push('/login')}
            accessibilityRole="button"
          >
            <Text style={styles.btnOutlineText}>Đăng nhập để chọn địa chỉ</Text>
          </Pressable>
        ) : (
          <View style={styles.loggedInActions}>
            <Pressable
              style={[styles.btn, styles.btnOutline, { flex: 1 }]}
              onPress={() => router.push('/addresses')}
              accessibilityRole="button"
            >
              <Ionicons name="add-circle-outline" size={17} color={colors.text} />
              <Text style={styles.btnOutlineText}>Thêm địa chỉ</Text>
            </Pressable>
            {selectedOrigin && (
              <Pressable
                style={styles.clearBtn}
                onPress={() => onSelectOrigin(null)}
                accessibilityRole="button"
              >
                <Text style={styles.clearBtnText}>Bỏ chọn</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      {/* 3. Modal chọn địa chỉ / khu vực */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => setModalVisible(false)}
        >
          <View style={styles.modalContent} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Chọn vị trí tính khoảng cách</Text>
              <Pressable
                onPress={() => setModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={colors.text} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              {/* Vị trí hiện tại */}
              <Pressable
                style={styles.optionRow}
                onPress={() => {
                  setModalVisible(false);
                  void handleLocateCurrent();
                }}
              >
                <View style={styles.optionIconBox}>
                  <Ionicons name="locate" size={18} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.optionTitle}>Vị trí hiện tại của thiết bị</Text>
                  <Text style={styles.optionSub}>Sử dụng GPS hoặc kết nối mạng</Text>
                </View>
              </Pressable>

              {/* Địa chỉ đã lưu của người mua (nếu đã đăng nhập) */}
              {savedAddresses.length > 0 && (
                <>
                  <Text style={styles.groupHeader}>Địa chỉ đã lưu của bạn</Text>
                  {savedAddresses.map((addr) => {
                    const coords = parseCoordinates(addr.latitude, addr.longitude);
                    return (
                      <Pressable
                        key={String(addr.id)}
                        style={styles.optionRow}
                        onPress={() => {
                          setModalVisible(false);
                          if (!coords) {
                            Alert.alert(
                              'Địa chỉ chưa có toạ độ',
                              'Địa chỉ này chưa có toạ độ GPS để tính khoảng cách. Bạn có thể cập nhật trong mục Sổ địa chỉ.',
                            );
                            return;
                          }
                          onSelectOrigin({
                            id: `addr-${addr.id}`,
                            label: addr.address,
                            coords,
                          });
                        }}
                      >
                        <View style={styles.optionIconBox}>
                          <Ionicons name="home-outline" size={18} color={colors.primary} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.optionTitle} numberOfLines={1}>
                              {addr.address}
                            </Text>
                            {addr.isDefault && (
                              <View style={styles.defaultPill}>
                                <Text style={styles.defaultPillText}>Mặc định</Text>
                              </View>
                            )}
                          </View>
                          <Text style={styles.optionSub}>
                            {addr.recipientName} • {addr.phone}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </>
              )}

              {/* Các khu vực phổ biến TP.HCM */}
              <Text style={styles.groupHeader}>Khu vực phổ biến tại TP.HCM</Text>
              {POPULAR_LOCATIONS.map((loc) => (
                <Pressable
                  key={loc.id}
                  style={styles.optionRow}
                  onPress={() => {
                    setModalVisible(false);
                    onSelectOrigin({
                      id: loc.id,
                      label: loc.name,
                      coords: loc.coords,
                    });
                  }}
                >
                  <View style={styles.optionIconBox}>
                    <Ionicons name="map-outline" size={17} color={colors.textMuted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.optionTitle}>{loc.name}</Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  iconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E6F7ED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headTextContainer: {
    flex: 1,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: '#1F2937',
    marginBottom: 4,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  controls: {
    marginTop: 14,
  },
  fieldLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#1F2937',
    marginBottom: 6,
  },
  dropdown: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: radius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  dropdownText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#1F2937',
    flex: 1,
    marginRight: 8,
  },
  dropdownPlaceholder: {
    color: '#6B7280',
    fontFamily: fonts.regular,
  },
  btn: {
    height: 44,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  btnPrimary: {
    backgroundColor: colors.primary,
    marginBottom: 8,
  },
  btnPrimaryText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  btnOutline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  btnOutlineText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: '#1F2937',
  },
  loggedInActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  clearBtn: {
    height: 44,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  clearBtnText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.danger,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
    marginBottom: 8,
  },
  modalTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: '#1F2937',
  },
  groupHeader: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#6B7280',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 14,
    marginBottom: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F3F4F6',
  },
  optionIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: '#1F2937',
  },
  optionSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
  },
  defaultPill: {
    backgroundColor: '#E6F7ED',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  defaultPillText: {
    fontFamily: fonts.medium,
    fontSize: 10,
    color: colors.primary,
  },
});

