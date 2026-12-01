import type { Id } from '@kadao/backend/dataModel';
import { useLocalSearchParams } from 'expo-router';

import { EventScreen } from '@/features/restaurants/event-screen';

export default function Route() {
  const { eventId } = useLocalSearchParams<{ eventId: Id<'restaurantEvents'> }>();
  return <EventScreen eventId={eventId} />;
}
