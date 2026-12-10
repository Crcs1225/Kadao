import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { cn } from '@/lib/cn';
import { useLanguage, useT } from '@/lib/i18n';

import { Chip } from './controls';
import { SelectRow } from './forms';
import { monthNames } from './month-calendar';
import { Text } from './text';

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/**
 * A date years away (a birthday, when a license ends): year, month, then day, all tapped. Opens under its row.
 * `years` in the order people look for them.
 */
export function DatePicker({ label, value, years, onChange }: { label: string; value: string; years: number[]; onChange: (date: string) => void }) {
  const t = useT();
  const { lang } = useLanguage();
  const months = monthNames(lang);
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(value ? Number(value.slice(0, 4)) : null);
  const [month, setMonth] = useState(value ? Number(value.slice(5, 7)) : null);
  const day = value ? Number(value.slice(8, 10)) : null;

  // Changing the year or month keeps the day when that month has it.
  const put = (y: number | null, m: number | null, d: number | null) => {
    setYear(y);
    setMonth(m);
    if (y && m && d) onChange(`${y}-${String(m).padStart(2, '0')}-${String(Math.min(d, daysIn(y, m))).padStart(2, '0')}`);
  };

  return (
    <View className="gap-3">
      <SelectRow title={value ? `${months[Number(value.slice(5, 7)) - 1]} ${day}, ${value.slice(0, 4)}` : t('Choose a date')} detail={label} selected={value !== ''} onPress={() => setOpen((o) => !o)} />
      {open ? (
        <View className="gap-3 rounded-field bg-white p-3">
          <Text weight="bold" className="text-sm">{t('Year')}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-2">
            {years.map((y) => <Chip key={y} label={String(y)} selected={y === year} onPress={() => put(y, month, day)} />)}
          </ScrollView>
          <Text weight="bold" className="text-sm">{t('Month')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {months.map((name, i) => <Chip key={name} label={name.slice(0, 3)} selected={i + 1 === month} onPress={() => put(year, i + 1, day)} />)}
          </View>
          {year && month ? (
            <>
              <Text weight="bold" className="text-sm">{t('Day')}</Text>
              <View className={cn('flex-row flex-wrap gap-2')}>
                {Array.from({ length: daysIn(year, month) }, (_, i) => i + 1).map((d) => <Chip key={d} label={String(d)} selected={d === day} onPress={() => { put(year, month, d); setOpen(false); }} />)}
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
