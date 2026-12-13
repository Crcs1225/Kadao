import { useLocalSearchParams } from 'expo-router';

import { SpotDetailScreen } from '@/features/places/spot-detail-screen';

export default function Route() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  return <SpotDetailScreen slug={slug} />;
}
