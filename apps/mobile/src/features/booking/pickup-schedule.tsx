import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { colors } from '@kadao/ui';
import { useFocusEffect } from 'expo-router';
import { Clock } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, Chip, Input, Text } from '@/components/ui';
import { manilaAt, manilaPickupAt, manilaToday } from '@/lib/time';

const clockTime = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const pad = (part: number) => String(part).padStart(2, '0');

export function usePickupSchedule() {
  const [day, setDay] = useState<string | null>(null);
  const [time, setTime] = useState('');
  const [now, setNow] = useState(Date.now);
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []));
  const today = manilaToday(now);
  const tomorrow = manilaToday(manilaAt(1, 0, now));
  const pickupAt = day ? manilaPickupAt(day, time, now) : null;
  const quoteDay = day === tomorrow ? tomorrow : today;
  return { day, setDay, time, setTime, today, tomorrow, pickupAt, quoteDay, valid: day === null || pickupAt !== null };
}

export function PickupSchedule({ schedule, onChange }: {
  schedule: ReturnType<typeof usePickupSchedule>;
  onChange: () => void;
}) {
  const { day, setDay, time, setTime, today, tomorrow, pickupAt } = schedule;
  const [draft, setDraft] = useState<Date | null>(null);
  const dayIsAvailable = day === today || day === tomorrow;

  function selectDay(value: string | null) {
    setDay(value);
    setDraft(null);
    onChange();
  }

  function selectTime(value: string) {
    setTime(value);
    onChange();
  }

  function setClock(value: Date) {
    // Native pickers use the device clock. Treat the displayed digits as a Manila wall-clock time.
    selectTime(`${pad(value.getHours())}:${pad(value.getMinutes())}`);
    setDraft(null);
  }

  function openClock() {
    const [hour = 9, minute = 0] = (time || '09:00').split(':').map(Number);
    setDraft(new Date(2000, 0, 15, hour, minute));
  }

  const error = day && !dayIsAvailable ? 'Choose today or tomorrow again.' :
    day && time.length === 5 && pickupAt === null ? 'Choose a valid future time.' : null;
  return (
    <Box className="gap-3">
      <Box className="flex-row flex-wrap gap-2">
        <Chip label="Now" selected={day === null} onPress={() => selectDay(null)} />
        <Chip label="Today" selected={day === today} onPress={() => selectDay(today)} />
        <Chip label="Tomorrow" selected={day === tomorrow} onPress={() => selectDay(tomorrow)} />
      </Box>
      {dayIsAvailable ? Platform.OS === 'web' ? (
        <Input value={time} onChangeText={(value) => {
          const digits = value.replace(/\D/g, '').slice(0, 4);
          selectTime(digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits);
        }} inputMode="numeric" placeholder="Choose time (24h HH:MM)" accessibilityLabel="Pickup time in Manila" />
      ) : (
        <Button title={pickupAt !== null ? clockTime.format(pickupAt) : time || 'Choose a time'} variant="outline"
          accessibilityLabel={pickupAt !== null ? `Change pickup time, ${clockTime.format(pickupAt)} Manila time` : 'Choose a pickup time'}
          icon={<Clock size={18} color={colors.primary} />} onPress={openClock} />
      ) : null}
      {dayIsAvailable && draft ? Platform.OS === 'android' ? (
        <DateTimePicker mode="time" value={draft} is24Hour={false} accentColor={colors.primary}
          onDismiss={() => setDraft(null)} onValueChange={(_, value) => setClock(value)} />
      ) : Platform.OS === 'ios' ? (
        <Box className="gap-2 rounded-card border border-line bg-white p-2">
          <DateTimePicker mode="time" display="spinner" value={draft} onValueChange={(_, value) => setDraft(value)} />
          <Button title="Use this time" variant="secondary" onPress={() => setClock(draft)} />
        </Box>
      ) : null : null}
      <Text className="text-xs text-muted">Scheduled pickups are available today and tomorrow in Manila time.</Text>
      {error ? <Text accessibilityLiveRegion="polite" className="text-sm text-danger">{error}</Text> : null}
    </Box>
  );
}
