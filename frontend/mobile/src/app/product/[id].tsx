import { useLocalSearchParams } from 'expo-router';

import { ProductDetailScreen } from '@/features/products/screens/ProductDetailScreen';

export default function ProductRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <ProductDetailScreen productId={Number(id)} />;
}
