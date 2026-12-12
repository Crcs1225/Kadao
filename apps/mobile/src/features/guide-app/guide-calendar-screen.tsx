import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { View } from 'react-native';

import { Card, InfoNote, LargeTitleScreen, LoadingState, MotionView, enterStep, Text } from '@/components/ui';
import { DateCalendar } from '@/components/date-calendar';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/format';
import { manilaToday } from '@/lib/time';


/** Guide app, Calendar: tap a day to open or close it; booked days are locked. */
export function GuideCalendarScreen() {
  const d = useQuery(api.guides.dashboard, { onDate: manilaToday() });
  const setDay = useMutation(api.guides.setDay);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!d) return <LargeTitleScreen title="Calendar"><LoadingState /></LargeTitleScreen>;
  const cal = d.calendar;
  const byDate = new Map(cal.map((day) => [day.date, day]));
  const open = cal.filter((c) => c.state === 'available').length;
  const booked = cal.filter((c) => c.state === 'booked').length;

  return (
    <LargeTitleScreen title="Calendar" subtitle={`${open} open days · ${booked} booked`}>
      <View className="gap-4 px-6 pt-2">
        <InfoNote>Tap a day to open or close it. Tourists can only request open days.</InfoNote>
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
        <MotionView entering={enterStep(1)}>
          <Card className="gap-3 p-4">
            {cal.length > 0 ? <DateCalendar
              firstDate={cal[0]!.date}
              lastDate={cal[cal.length - 1]!.date}
              isDateDisabled={(date) => pending !== null || byDate.get(date)?.state === 'booked'}
              onSelect={(date) => {
                const day = byDate.get(date);
                if (!day || day.state === 'booked' || pending !== null) return;
                setPending(date);
                setError(null);
                setDay({ date, available: day.state !== 'available' })
                  .catch((e: unknown) => setError(errorMessage(e)))
                  .finally(() => setPending(null));
              }}
              dayDetails={(date) => {
                const day = byDate.get(date);
                if (!day) return;
                return {
                  label: day.state === 'booked' ? 'booked' : day.state === 'available' ? 'open, tap to close' : 'off, tap to open',
                  content: (
                    <View className={cn(
                      'h-8 w-8 items-center justify-center rounded-input',
                      day.state === 'booked' ? 'bg-primary' : day.state === 'available' ? 'border border-success/40 bg-success-soft' : 'bg-cream',
                      pending === date && 'opacity-50',
                    )}>
                      <Text weight="bold" className={cn('text-sm', day.state === 'booked' ? 'text-white' : day.state === 'available' ? 'text-success' : 'text-muted')}>
                        {Number(date.slice(8))}
                      </Text>
                    </View>
                  ),
                };
              }}
            /> : <Text className="text-sm text-muted">No days to manage.</Text>}
            <View className="flex-row flex-wrap gap-4 pt-1">
              <Legend className="border border-success/40 bg-success-soft" label="Open" />
              <Legend className="bg-primary" label="Booked" />
              <Legend className="bg-cream" label="Off" />
            </View>
          </Card>
        </MotionView>
      </View>
    </LargeTitleScreen>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={cn('h-3.5 w-3.5 rounded', className)} />
      <Text className="text-xs text-muted">{label}</Text>
    </View>
  );
}
