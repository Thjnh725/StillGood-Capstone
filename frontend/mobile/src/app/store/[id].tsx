import { useLocalSearchParams } from 'expo-router';

import { StoreDetailScreen } from '@/features/stores/screens/StoreDetailScreen';

export default function StoreRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <StoreDetailScreen storeId={Number(id)} />;
}

