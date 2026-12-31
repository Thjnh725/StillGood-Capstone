import { useLocalSearchParams } from 'expo-router';

import { OrderDetailScreen } from '@/features/orders/screens/OrderDetailScreen';

export default function OrderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <OrderDetailScreen orderId={Number(id)} />;
}
