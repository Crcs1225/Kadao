import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Car, Check, ChevronRight, ClipboardList, Compass, ShieldAlert, type LucideIcon } from 'lucide-react-native';
import { View } from 'react-native';
import { ZoomIn } from 'react-native-reanimated';

import { Card, Icon, MotionView, ProgressRing, Text } from '@/components/ui';
import { Pressable } from '@/components/ui/gluestack';
import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';
import { manilaToday } from '@/lib/time';
import { useTripPlan } from '@/lib/trip-plan';

type Step = { id: string; Glyph: LucideIcon; title: string; done: boolean; go: () => void };

/**
 * New-user checklist on Home (habit-tracker pattern): a ring that fills as real first steps are done.
 * Every step is read from real data; the card disappears once all are done.
 */
export function GettingStarted() {
  const t = useT();
  const details = useQuery(api.me.details, {});
  const bookings = useQuery(api.myBookings.list, { type: 'all', today: manilaToday() });
  const plan = useTripPlan();
  if (details === undefined || bookings === undefined || !plan.ready) return null;

  const rows = bookings.rows;
  const steps: Step[] = [
    { id: 'sos', Glyph: ShieldAlert, title: 'Add an emergency contact', done: !!details?.emergencyContact, go: () => router.push('/my-details') },
    { id: 'ride', Glyph: Car, title: 'Book your first ride', done: rows.some((r) => r.type === 'ride'), go: () => router.push('/tourist/book-ride') },
    { id: 'explore', Glyph: Compass, title: 'Try a tour, stay or meal', done: rows.some((r) => r.type !== 'ride'), go: () => router.push('/tourist/tours') },
    { id: 'plan', Glyph: ClipboardList, title: 'Make a trip plan', done: plan.items.length > 0, go: () => router.push('/tourist/plan') },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  return (
    <Card className="gap-4">
      <View className="flex-row items-center gap-4">
        <ProgressRing value={done / steps.length} size={64} stroke={7}>
          <Text weight="extrabold" className="text-base">{`${done}/${steps.length}`}</Text>
        </ProgressRing>
        <View className="flex-1">
          <Text weight="extrabold" className="text-lg">
            {t('Get set for your trip')}
          </Text>
          <Text className="text-xs text-muted">{t('A few quick steps so Kadao can help you best.')}</Text>
        </View>
      </View>
      <View className="gap-1">
        {steps.map((s) => (
          <Pressable
            key={s.id}
            accessibilityRole="button"
            accessibilityState={{ checked: s.done }}
            disabled={s.done}
            onPress={s.go}
            className="min-h-12 flex-row items-center gap-3 rounded-input px-2 data-[active=true]:bg-cream">
            {s.done ? (
              <MotionView entering={ZoomIn.springify().damping(12)} className="h-8 w-8 items-center justify-center rounded-full bg-success">
                <Icon as={Check} size="sm" className="text-white" />
              </MotionView>
            ) : (
              <View className="h-8 w-8 items-center justify-center rounded-full bg-primary-soft">
                <Icon as={s.Glyph} size="sm" className="text-primary" />
              </View>
            )}
            <Text weight="semibold" className={cn('flex-1 text-sm', s.done && 'text-muted line-through')}>
              {t(s.title)}
            </Text>
            {s.done ? null : <Icon as={ChevronRight} size="sm" className="text-faint" />}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}
