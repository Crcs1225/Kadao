import { useLocalSearchParams } from 'expo-router';

import { BookRideScreen } from '@/features/booking/book-ride-screen';

export default function Route() {
  const { to } = useLocalSearchParams<{ to?: string }>();
  return <BookRideScreen to={to} />;
}
