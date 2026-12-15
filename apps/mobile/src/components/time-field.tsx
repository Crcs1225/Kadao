import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { colors } from '@kadao/ui';
import { ChevronDown, Clock3 } from 'lucide-react-native';
import { createElement, useState, type ChangeEvent } from 'react';
import { Platform } from 'react-native';

import { Button, Text } from '@/components/ui';
import { HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { clockLabel } from '@/lib/time';

const CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const pad = (part: number) => String(part).padStart(2, '0');

/**
 * A time of day ("18:30", Manila time), chosen on the phone's own clock: a dialog on Android, a wheel on iPhone, the
 * browser's time input on the web. Every time in the app is asked with this; nobody types one.
 */
export function TimeField({ label, value, initialTime = '09:00', onSelect }: {
  label: string;
  value: string;
  /** Where the clock opens when no time is chosen yet. */
  initialTime?: string;
  onSelect: (time: string) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>();
  const [hours, minutes] = (CLOCK.test(value) ? value : initialTime).split(':').map(Number);
  // The picker uses the device's clock: its digits are read as Manila time.
  const shown = draft ?? new Date(2000, 0, 15, hours, minutes);

  function confirm(selection: Date) {
    onSelect(`${pad(selection.getHours())}:${pad(selection.getMinutes())}`);
    setOpen(false);
  }

  if (Platform.OS === 'web') {
    return (
      <HStack className="min-h-12 items-center gap-3 rounded-input border border-line bg-white px-3 py-2">
        <Icon as={Clock3} size="md" className="text-primary" />
        <Text weight="semibold" className="flex-1 text-sm">{label}</Text>
        {createElement('input', {
          type: 'time', value, 'aria-label': label,
          onChange: (event: ChangeEvent<HTMLInputElement>) => { if (CLOCK.test(event.target.value)) onSelect(event.target.value); },
          style: { border: 0, background: 'transparent', color: colors.ink, font: 'inherit', minHeight: 32 },
        })}
      </HStack>
    );
  }

  return (
    <VStack className="gap-2">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
        onPress={() => { setDraft(undefined); setOpen(!open); }}
        className="min-h-12 flex-row items-center gap-3 rounded-input border border-line bg-white px-3 py-2 data-[active=true]:bg-primary-soft">
        <Icon as={Clock3} size="md" className="text-primary" />
        <VStack className="min-w-0 flex-1">
          <Text weight={value ? 'medium' : 'semibold'} className={value ? 'text-xs text-muted' : 'text-sm'}>{label}</Text>
          {value ? <Text weight="bold" className="text-sm">{clockLabel(value)}</Text> : null}
        </VStack>
        <Icon as={ChevronDown} size="md" className="text-muted" />
      </Pressable>
      {open && Platform.OS === 'android' ? (
        <DateTimePicker mode="time" presentation="dialog" is24Hour={false} accentColor={colors.primary} value={shown}
          onDismiss={() => setOpen(false)} onValueChange={(_, selection) => confirm(selection)} />
      ) : null}
      {open && Platform.OS === 'ios' ? (
        <VStack className="gap-2 rounded-input border border-line bg-white p-2">
          <DateTimePicker mode="time" display="spinner" locale="en_US" value={shown} onValueChange={(_, selection) => setDraft(selection)} />
          <Button title={t('Use this time')} variant="outline" onPress={() => confirm(shown)} />
        </VStack>
      ) : null}
    </VStack>
  );
}
