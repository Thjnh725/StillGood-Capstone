import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { colors, fonts, radius } from '@/shared/theme/tokens';
import { RequireBuyer } from '@/shared/ui/RequireLogin';
import { EmptyView, ErrorView, LoadingView } from '@/shared/ui/StateViews';

import { AddressFormModal } from '../components/AddressFormModal';
import { AddressItem } from '../components/AddressItem';
import {
  useAddresses,
  useCreateAddress,
  useDeleteAddress,
  useSetDefaultAddress,
  useUpdateAddress,
} from '../hooks/useAddresses';
import type { Address, AddressInput } from '../types/address';

function AddressListContent() {
  const addressesQuery = useAddresses();
  const createMutation = useCreateAddress();
  const updateMutation = useUpdateAddress();
  const deleteMutation = useDeleteAddress();
  const setDefaultMutation = useSetDefaultAddress();

  const [modalVisible, setModalVisible] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);

  const openCreateModal = () => {
    setEditingAddress(null);
    setModalVisible(true);
  };

  const openEditModal = (address: Address) => {
    setEditingAddress(address);
    setModalVisible(true);
  };

  const handleSubmit = async (data: AddressInput) => {
    try {
      if (editingAddress) {
        await updateMutation.mutateAsync({ id: editingAddress.id, data });
        Alert.alert('Thành công', 'Đã cập nhật địa chỉ nhận hàng.');
      } else {
        await createMutation.mutateAsync(data);
        Alert.alert('Thành công', 'Đã thêm địa chỉ nhận hàng mới.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu địa chỉ.';
      Alert.alert('Lỗi', msg);
      throw err;
    }
  };

  const handleSetDefault = (address: Address) => {
    setDefaultMutation.mutate(address, {
      onSuccess: () => {
        Alert.alert('Thành công', 'Đã đổi địa chỉ mặc định.');
      },
      onError: (err) => {
        Alert.alert('Lỗi', err.message);
      },
    });
  };

  const handleDelete = (address: Address) => {
    deleteMutation.mutate(address.id, {
      onSuccess: () => {
        Alert.alert('Thành công', 'Đã xóa địa chỉ nhận hàng.');
      },
      onError: (err) => {
        Alert.alert('Lỗi', err.message);
      },
    });
  };

  if (addressesQuery.isLoading) return <LoadingView />;
  if (addressesQuery.isError) {
    return (
      <ErrorView
        error={addressesQuery.error}
        onRetry={() => void addressesQuery.refetch()}
      />
    );
  }

  const list = addressesQuery.data ?? [];

  return (
    <View style={styles.root}>
      <View style={styles.topBar}>
        <View style={styles.titleContainer}>
          <Text style={styles.subtitle}>Chọn hoặc quản lý địa chỉ giao hàng</Text>
        </View>
        <Pressable
          style={styles.addButton}
          onPress={openCreateModal}
          accessibilityLabel="Thêm địa chỉ"
        >
          <Ionicons name="add" size={18} color="#fff" />
          <Text style={styles.addButtonText}>Thêm mới</Text>
        </Pressable>
      </View>

      {list.length === 0 ? (
        <EmptyView
          title="Chưa có địa chỉ nhận hàng"
          text="Thêm địa chỉ đầu tiên để thuận tiện khi mua sắm."
        />
      ) : (
        <FlatList
          data={list}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <AddressItem
              address={item}
              onEdit={openEditModal}
              onSetDefault={handleSetDefault}
              onDelete={handleDelete}
              isSettingDefault={
                setDefaultMutation.isPending &&
                setDefaultMutation.variables?.id === item.id
              }
              isDeleting={
                deleteMutation.isPending &&
                deleteMutation.variables === item.id
              }
            />
          )}
          refreshControl={
            <RefreshControl
              refreshing={addressesQuery.isRefetching}
              onRefresh={() => void addressesQuery.refetch()}
              colors={[colors.primary]}
            />
          }
        />
      )}

      <AddressFormModal
        visible={modalVisible}
        onClose={() => setModalVisible(false)}
        onSubmit={handleSubmit}
        initialAddress={editingAddress}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
      />
    </View>
  );
}

export function AddressListScreen() {
  return (
    <RequireBuyer>
      <AddressListContent />
    </RequireBuyer>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  titleContainer: {
    flex: 1,
  },
  subtitle: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    gap: 4,
  },
  addButtonText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#fff',
  },
  listContent: {
    padding: 16,
    gap: 12,
  },
});
