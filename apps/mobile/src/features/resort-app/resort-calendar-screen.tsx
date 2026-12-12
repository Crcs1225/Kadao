import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { BedDouble, Lock, Unlock } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ConfirmDialog, Icon, InfoNote, LargeTitleScreen, LoadingState, SectionCard, Text, useNotify } from '@/components/ui';
import { DateCalendar } from '@/components/date-calendar';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { addDays, shortDay } from './shared';

type Pick = { roomId: Id<'rooms'>; room: string; date: string; free: number };

/** Stay owner app, Calendar: free / booked / closed units per room for two weeks; tap a night to close one unit. */
export function ResortCalendarScreen() {
  const today = manilaToday();
  const rooms = useQuery(api.resortCalendar.month, { from: today, until: addDays(today, 14) });
  const close = useMutation(api.resortCalendar.close);
  const reopen = useMutation(api.resortCalendar.reopen);
  const notify = useNotify();
  const [pick, setPick] = useState<Pick | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (rooms === undefined) return <LargeTitleScreen title="Calendar"><LoadingState /></LargeTitleScreen>;

  return (
    <LargeTitleScreen title="Calendar" subtitle="Next two weeks">
      <View className="gap-5 px-6 pt-2">
        <InfoNote>The number below each date shows how many rooms are free that night. Tap a night with a free room to close one for repairs or private use.</InfoNote>
        {error ? <InfoNote tone="error">{error}</InfoNote> : null}
        {rooms.length === 0 ? <InfoNote tone="warning">Add rooms on the web console first.</InfoNote> : null}
        {rooms.map((room, i) => (
          <SectionCard key={room._id} Icon={BedDouble} title={room.name} hint={`${room.units} ${room.units === 1 ? 'room' : 'rooms'}`} index={i + 1}>
            <DateCalendar
              firstDate={today}
              lastDate={addDays(today, 13)}
              isDateDisabled={(date) => !room.days.find((day) => day.date === date)?.available}
              onSelect={(date) => {
                const day = room.days.find((entry) => entry.date === date);
                if (day?.available) setPick({ roomId: room._id, room: room.name, date, free: day.available });
              }}
              dayDetails={(date) => {
                const day = room.days.find((entry) => entry.date === date);
                if (!day) return;
                const full = day.available === 0 && (day.closed === 0 || day.booked > 0);
                return {
                  label: `${day.available} free, ${day.booked} booked, ${day.closed} closed${day.requested ? `, ${day.requested} waiting` : ''}`,
                  content: (
                    <View className={cn('my-0.5 min-h-12 w-9 items-center justify-center rounded-input border',
                      day.available > 0 ? 'border-success/40 bg-success-soft' : full ? 'border-primary bg-primary' : 'border-line bg-cream')}>
                      <Text weight="semibold" className={cn('text-[10px]', full ? 'text-white' : 'text-muted')}>{Number(date.slice(8))}</Text>
                      <Text weight="extrabold" className={cn('text-sm', day.available > 0 ? 'text-success' : full ? 'text-white' : 'text-muted')}>{day.available}</Text>
                      {day.requested ? <View className="h-1.5 w-1.5 rounded-full bg-warning" /> : <View className="h-1.5" />}
                    </View>
                  ),
                };
              }}
            />
            {room.closures.map((c) => (
              <View key={c._id} className="flex-row items-center gap-3 rounded-input bg-cream px-3 py-2">
                <Icon as={Lock} size="sm" className="text-muted" />
                <Text className="flex-1 text-xs">{`${c.units} closed · ${c.from} → ${c.until}${c.note ? ` · ${c.note}` : ''}`}</Text>
                <Button
                  title="Reopen"
                  variant="ghost"
                  className="min-h-8 px-2"
                  textClassName="text-xs"
                  icon={<Icon as={Unlock} size="xs" className="text-primary" />}
                  onPress={() => {
                    setError(null);
                    reopen({ closureId: c._id })
                      .then(() => notify.success('Reopened'))
                      .catch((e: unknown) => setError(errorMessage(e)));
                  }}
                />
              </View>
            ))}
          </SectionCard>
        ))}
        <View className="flex-row flex-wrap gap-4">
          <Legend className="border border-success/40 bg-success-soft" label="Free" />
          <Legend className="bg-primary" label="Full" />
          <Legend className="bg-cream" label="Closed" />
          <Legend className="bg-warning" label="Guest waiting" round />
        </View>
      </View>
      <ConfirmDialog
        open={pick !== null}
        icon={<Icon as={Lock} size="xl" className="text-primary" />}
        title="Close one room for this night?"
        message={pick ? `${pick.room} · ${shortDay(pick.date)}. ${pick.free} free now. Guests cannot book it until you reopen it.` : undefined}
        confirmLabel="Close it"
        onConfirm={() => {
          const p = pick;
          setPick(null);
          if (!p) return;
          setError(null);
          close({ roomId: p.roomId, from: p.date, until: addDays(p.date, 1), units: 1, note: 'Closed from the app' })
            .then(() => notify.success('Night closed'))
            .catch((e: unknown) => setError(errorMessage(e)));
        }}
        onClose={() => setPick(null)}
      />
    </LargeTitleScreen>
  );
}

function Legend({ className, label, round }: { className: string; label: string; round?: boolean }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <View className={cn(round ? 'h-2 w-2 rounded-full' : 'h-3.5 w-3.5 rounded', className)} />
      <Text className="text-xs text-muted">{label}</Text>
    </View>
  );
}
