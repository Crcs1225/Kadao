import { colors } from '@kadao/ui';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { createContext, useContext, useMemo, useState, type ComponentProps } from 'react';
import { Pressable, View } from 'react-native';
import { Calendar, LocaleConfig, type DateData } from 'react-native-calendars';

import { cn } from '@/lib/cn';
import { useLanguage, useT } from '@/lib/i18n';

import { Text } from './text';

const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const FIL = ['Enero', 'Pebrero', 'Marso', 'Abril', 'Mayo', 'Hunyo', 'Hulyo', 'Agosto', 'Setyembre', 'Oktubre', 'Nobyembre', 'Disyembre'];
const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAYS_FIL = ['Linggo', 'Lunes', 'Martes', 'Miyerkules', 'Huwebes', 'Biyernes', 'Sabado'];
const locale = (months: string[], days: string[]) => ({ monthNames: months, monthNamesShort: months.map((m) => m.slice(0, 3)), dayNames: days, dayNamesShort: days.map((d) => d.slice(0, 3)) });
LocaleConfig.locales.en = locale(EN, DAYS_EN);
LocaleConfig.locales.fil = locale(FIL, DAYS_FIL);

/** The library keeps one language for all calendars: set before it draws. */
const speak = (lang: 'en' | 'fil') => { LocaleConfig.defaultLocale = lang; };

/** How a day looks and why. `off`: it cannot be tapped. */
export type DayMark = { look?: 'open' | 'booked' | 'full'; off?: boolean; note?: string };
export const monthNames = (lang: 'en' | 'fil') => (lang === 'fil' ? FIL : EN);

type Cells = { min: string; max: string; start: string | null; end: string | null; mark?: (day: string) => DayMark | undefined; onPress: (day: string) => void };
const CellsContext = createContext<Cells | null>(null);

/** One day: at least 44 px tall, read out with its date and note. */
function DayCell({ date }: { date?: DateData }) {
  const { lang } = useLanguage();
  const c = useContext(CellsContext);
  if (!c || !date) return <View className="h-12 w-full" />;
  const day = date.dateString;
  const mark = c.mark?.(day);
  const off = day < c.min || day > c.max || mark?.off === true;
  const isStart = day === c.start;
  const isEnd = day === c.end;
  const picked = isStart || isEnd;
  const between = c.start !== null && c.end !== null && day > c.start && day < c.end;
  const look = off && !mark?.look ? undefined : mark?.look;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${(lang === 'fil' ? FIL : EN)[date.month - 1]} ${date.day}${mark?.note ? `, ${mark.note}` : ''}`}
      accessibilityState={{ selected: picked || between, disabled: off }}
      disabled={off}
      onPress={() => c.onPress(day)}
      className="h-12 w-full items-center justify-center active:opacity-60">
      {/* The band joining check-in and check-out. */}
      {between || (picked && c.start && c.end && c.start !== c.end)
        ? <View className={cn('absolute bottom-1 top-1 bg-primary-soft', between ? 'left-0 right-0' : isStart ? 'left-1/2 right-0' : 'left-0 right-1/2')} /> : null}
      <View className={cn('h-10 w-10 items-center justify-center rounded-full', picked ? 'bg-primary' : look === 'open' ? 'bg-success-soft' : look === 'booked' ? 'bg-pink' : between ? 'bg-primary-soft' : 'bg-white')}>
        <Text weight={picked || look === 'open' || look === 'booked' ? 'bold' : 'medium'}
          className={cn('text-base', picked ? 'text-white' : look === 'open' ? 'text-success' : look === 'booked' ? 'text-on-pink' : off ? 'text-faint' : between ? 'text-primary' : 'text-ink', look === 'full' && !picked && 'line-through')}>
          {date.day}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * A month to choose a day (`start`) or a range (`start` to `end`), or to show what each day is (`mark`).
 * Days are "YYYY-MM-DD". The arrows and swiping stop at the first and last month.
 */
export function MonthCalendar({ min, max, start = null, end = null, mark, onPress, onMonth }: Partial<Pick<Cells, 'start' | 'end' | 'mark'>> & Pick<Cells, 'min' | 'max' | 'onPress'> & { /** The first day of the month now shown. */ onMonth?: (first: string) => void }) {
  const t = useT();
  const { lang } = useLanguage();
  const [month, setMonth] = useState((start ?? min).slice(0, 7));
  const cells = useMemo(() => ({ min, max, start, end, mark, onPress }), [min, max, start, end, mark, onPress]);
  const first = month <= min.slice(0, 7);
  const last = month >= max.slice(0, 7);
  speak(lang);
  return (
    <CellsContext value={cells}>
      <Calendar
        key={lang}
        initialDate={start ?? min}
        minDate={min}
        maxDate={max}
        hideExtraDays
        enableSwipeMonths={!first && !last}
        disableArrowLeft={first}
        disableArrowRight={last}
        dayComponent={DayCell}
        onMonthChange={(m: DateData) => {
          setMonth(m.dateString.slice(0, 7));
          onMonth?.(`${m.dateString.slice(0, 7)}-01`);
        }}
        renderArrow={(direction) => {
          const Icon = direction === 'left' ? ChevronLeft : ChevronRight;
          const off = direction === 'left' ? first : last;
          return <View accessibilityLabel={direction === 'left' ? t('Previous month') : t('Next month')} className={cn('h-11 w-11 items-center justify-center rounded-full bg-primary-soft', off && 'opacity-30')}><Icon size={20} color={colors.primary} /></View>;
        }}
        style={{ paddingLeft: 0, paddingRight: 0 }}
        theme={{
          calendarBackground: 'transparent', monthTextColor: colors.ink, textSectionTitleColor: colors.muted,
          textMonthFontFamily: 'PlusJakartaSans_800ExtraBold', textMonthFontSize: 18, textDayHeaderFontFamily: 'PlusJakartaSans_600SemiBold', textDayHeaderFontSize: 12,
          // The library pads each arrow and the row around it, which pushed the arrows off narrow cards.
          'stylesheet.calendar.header': {
            header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 8 },
            arrow: { padding: 0 },
          },
        } as ComponentProps<typeof Calendar>['theme']}
      />
    </CellsContext>
  );
}

/** What the colors on a calendar mean. */
export function CalendarLegend({ items }: { items: { look: 'open' | 'booked' | 'off'; label: string }[] }) {
  return (
    <View className="flex-row flex-wrap gap-x-4 gap-y-2">
      {items.map((i) => (
        <View key={i.label} className="flex-row items-center gap-2">
          <View className={cn('h-4 w-4 rounded-full', i.look === 'open' ? 'bg-success-soft border border-success' : i.look === 'booked' ? 'bg-pink border border-on-pink' : 'border border-faint bg-white')} />
          <Text className="text-xs text-muted">{i.label}</Text>
        </View>
      ))}
    </View>
  );
}
