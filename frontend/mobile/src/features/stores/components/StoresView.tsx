import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { colors, fonts } from '@/shared/theme/tokens';
import { EmptyView, ErrorView, LoadingView } from '@/shared/ui/StateViews';

import { useStores } from '../hooks/useStores';
import { useLocationStore } from '../store/locationStore';
import type { Store } from '../types/store';
import { distanceKm, parseCoordinates } from '../utils/distance';
import { BuyerLocationPanel } from './BuyerLocationPanel';
import { StoreCard } from './StoreCard';

export function StoresView({
  search = '',
  onVisitStore,
}: {
  search?: string;
  onVisitStore?: (store: Store) => void;
}) {
  const router = useRouter();
  const query = useStores();
  const origin = useLocationStore((s) => s.origin);
  const setOrigin = useLocationStore((s) => s.setOrigin);

  const handleVisit = onVisitStore ?? ((s: Store) => {
    router.push({ pathname: '/store/[id]', params: { id: String(s.id) } });
  });

  const stores = useMemo(() => {
    let list = (query.data ?? []).map((s) => {
      const storeCoords = parseCoordinates(s.latitude, s.longitude);
      const d = origin ? distanceKm(origin.coords, storeCoords) : null;
      return { ...s, distance: d };
    });

    if (search.trim()) {
      const lower = search.toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(lower) ||
          s.address.toLowerCase().includes(lower) ||
          (s.description && s.description.toLowerCase().includes(lower)),
      );
    }

    if (origin) {
      list.sort((a, b) => {
        if (a.distance == null && b.distance == null) return 0;
        if (a.distance == null) return 1;
        if (b.distance == null) return -1;
        return a.distance - b.distance;
      });
    }

    return list;
  }, [query.data, search, origin]);

  if (query.isLoading) {
    return <LoadingView message="Đang tải danh sách cửa hàng đối tác…" />;
  }

  if (query.isError) {
    return <ErrorView error={query.error} onRetry={() => void query.refetch()} />;
  }

  const renderHeader = (
    <View style={styles.header}>
      <BuyerLocationPanel
        selectedOrigin={origin}
        onSelectOrigin={setOrigin}
      />
      <View style={styles.titleRow}>
        <Text style={styles.headerTitle}>
          <Text style={styles.headerCount}>{stores.length}</Text> cửa hàng đối tác
          {origin ? ' (Gần bạn nhất)' : ''}
        </Text>
        <Text style={styles.headerSub}>
          {origin
            ? `Đang tính khoảng cách từ: ${origin.label}`
            : 'Các siêu thị, đại lý thực phẩm cận date uy tín đã được xác thực'}
        </Text>
      </View>
    </View>
  );

  if (stores.length === 0) {
    return (
      <View style={{ flex: 1 }}>
        <FlatList
          data={[]}
          renderItem={() => null}
          ListHeaderComponent={
            <>
              {renderHeader}
              <EmptyView
                title="Không tìm thấy cửa hàng"
                text={search ? `Không có cửa hàng nào khớp với "${search}".` : 'Chưa có cửa hàng nào được kích hoạt.'}
                iconName="storefront-outline"
              />
            </>
          }
          contentContainerStyle={styles.listContent}
        />
      </View>
    );
  }

  return (
    <FlatList
      data={stores}
      keyExtractor={(s) => String(s.id)}
      renderItem={({ item }) => (
        <StoreCard store={item} onVisitStore={handleVisit} />
      )}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => void query.refetch()}
          tintColor={colors.primary}
          colors={[colors.primary]}
        />
      }
      ListHeaderComponent={renderHeader}
    />
  );
}

const styles = StyleSheet.create({
  listContent: {
    padding: 16,
    paddingBottom: 24,
  },
  header: {
    marginBottom: 12,
  },
  titleRow: {
    marginTop: 4,
    marginBottom: 10,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.text,
  },
  headerCount: {
    color: colors.primary,
  },
  headerSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 2,
  },
});
