import { createCalendar, type ICalendarProps } from '@gluestack-ui/core/calendar/creator';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, ScrollView, Text as NativeText, View } from 'react-native';

import { Icon, monthNames, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useLanguage, useT } from '@/lib/i18n';

type DayDetails = (date: string) => { label: string; content: ReactNode } | undefined;
const DayDetailsContext = createContext<DayDetails | undefined>(undefined);

function DayCell(props: ComponentProps<typeof Pressable>) {
  const getDetails = useContext(DayDetailsContext);
  const label = props['aria-label'];
  const date = label ? new Date(label) : null;
  const details = date && Number.isFinite(date.getTime()) ? getDetails?.(dateKey(date)) : undefined;
  return <Pressable {...props} aria-label={details ? `${label}: ${details.label}` : label} className="min-h-11 flex-1 items-center justify-center" />;
}

const Calendar = createCalendar({
  Root: (props: ComponentProps<typeof View> & ICalendarProps) => <View {...props} />,
  Header: View,
  HeaderPrevButton: Pressable,
  HeaderNextButton: Pressable,
  HeaderTitle: NativeText,
  HeaderMonthSelect: Pressable,
  HeaderYearSelect: Pressable,
  WeekDaysHeader: View,
  WeekDay: NativeText,
  Body: View,
  Grid: View,
  Week: (props: ComponentProps<typeof View>) => <View {...props} className="flex-row" />,
  Day: DayCell,
  DayText: NativeText,
  DayIndicator: View,
  WeekNumber: NativeText,
  Footer: View,
});

function calendarDate(date: string) {
  return new Date(`${date}T00:00:00`);
}

function dateKey(value: Date) {
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${day}`;
}

function dateLabel(date: string) {
  return calendarDate(date).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

/** Four choices on a row: the years and months of a date far away (a birthday, when a license ends). */
function Choices({ items, selected, onPress }: { items: { id: number; label: string; off?: boolean }[]; selected: number; onPress: (id: number) => void }) {
  return (
    <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled" className="max-h-72" contentContainerClassName="flex-row flex-wrap">
      {items.map(({ id, label, off }) => (
        <View key={id} className="w-1/4 p-1">
          <Pressable accessibilityRole="button" accessibilityState={{ selected: id === selected, disabled: off === true }} disabled={off} onPress={() => onPress(id)}
            className={cn('min-h-11 items-center justify-center rounded-full active:opacity-60', id === selected ? 'bg-primary' : 'bg-white', off && 'opacity-30')}>
            <Text weight={id === selected ? 'bold' : 'medium'} className={cn('text-sm', id === selected && 'text-white')}>{label}</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  );
}

type DateCalendarProps = {
  date?: string;
  firstDate: string;
  lastDate: string;
  onSelect: (date: string) => void;
  isDateDisabled?: (date: string) => boolean;
  dayDetails?: DayDetails;
};

export function DateCalendar({ date, firstDate, lastDate, onSelect, isDateDisabled, dayDetails }: DateCalendarProps) {
  const t = useT();
  const { lang } = useLanguage();
  const months = monthNames(lang);
  const minDate = calendarDate(firstDate);
  const selectedDate = date ? calendarDate(date) : undefined;
  const initialDate = date && selectedDate && selectedDate >= minDate && date <= lastDate ? selectedDate : minDate;
  const [month, setMonth] = useState(() => new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const years = Array.from({ length: Number(lastDate.slice(0, 4)) - minDate.getFullYear() + 1 }, (_, i) => minDate.getFullYear() + i);
  // More than two calendar years: tap the title to jump to a year, then a month. A new date starts on the year.
  const far = years.length > 2;
  const [jump, setJump] = useState<'year' | 'month' | null>(far && !date ? 'year' : null);
  const monthKey = (index: number) => `${month.getFullYear()}-${String(index + 1).padStart(2, '0')}`;

  if (jump) {
    return (
      <View className="gap-2 rounded-input border border-line bg-white p-2">
        <Text weight="bold" className="px-2 pt-1 text-sm">{jump === 'year' ? t('Year') : `${t('Month')} · ${month.getFullYear()}`}</Text>
        {jump === 'year' ? (
          // A past date (a birthday) is looked for from the newest year down.
          <Choices selected={date ? month.getFullYear() : 0} onPress={(year) => { setMonth(new Date(year, month.getMonth(), 1)); setJump('month'); }}
            items={(years[0]! < new Date().getFullYear() ? [...years].reverse() : years).map((year) => ({ id: year, label: String(year) }))} />
        ) : (
          <Choices selected={date ? month.getMonth() : -1} onPress={(index) => { setMonth(new Date(month.getFullYear(), index, 1)); setJump(null); }}
            items={months.map((name, id) => ({ id, label: name.slice(0, 3), off: monthKey(id) < firstDate.slice(0, 7) || monthKey(id) > lastDate.slice(0, 7) }))} />
        )}
      </View>
    );
  }

  const title = `${months[month.getMonth()]} ${month.getFullYear()}`;
  return (
    <DayDetailsContext.Provider value={dayDetails}>
      <Calendar
        value={selectedDate}
        minDate={minDate}
        maxDate={calendarDate(lastDate)}
        disabledDates={isDateDisabled ? (day) => isDateDisabled(dateKey(day)) : undefined}
        initialMonth={month}
        onMonthChange={setMonth}
        enableAnimation={false}
        className="rounded-input border border-line bg-white p-2"
        onDayPress={(value) => onSelect(dateKey(value))}
        renderDay={(day, state) => (
          dayDetails?.(dateKey(day))?.content ?? <View className={cn('h-8 w-8 items-center justify-center rounded-full', state.isSelected ? 'bg-primary' : 'bg-white')}>
            <Text
              weight={state.isSelected ? 'bold' : 'medium'}
              className={cn('text-sm', state.isSelected ? 'text-white' : (state.isDisabled || state.isOutsideMonth) && 'text-muted opacity-60')}>
              {day.getDate()}
            </Text>
          </View>
        )}>
        <Calendar.Header className="flex-row items-center justify-between">
          <Calendar.HeaderPrevButton accessibilityRole="button" accessibilityLabel={t('Previous month')} className="h-11 w-11 items-center justify-center disabled:opacity-30">
            <Icon as={ChevronLeft} className="text-primary" />
          </Calendar.HeaderPrevButton>
          {far ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${t('Choose the year')}`} onPress={() => setJump('year')} className="min-h-11 flex-row items-center gap-1 rounded-full bg-primary-soft px-4 active:opacity-60">
              <Text weight="bold" className="text-sm text-primary">{title}</Text>
              <Icon as={ChevronDown} size="sm" className="text-primary" />
            </Pressable>
          ) : <Text weight="bold">{title}</Text>}
          <Calendar.HeaderNextButton accessibilityRole="button" accessibilityLabel={t('Next month')} className="h-11 w-11 items-center justify-center disabled:opacity-30">
            <Icon as={ChevronRight} className="text-primary" />
          </Calendar.HeaderNextButton>
        </Calendar.Header>
        <Calendar.WeekDaysHeader className="flex-row py-2">
          {(lang === 'fil' ? ['Lin', 'Lun', 'Mar', 'Miy', 'Huw', 'Biy', 'Sab'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).map((day) => (
            <Text key={day} className="flex-1 text-center text-xs text-muted">{day}</Text>
          ))}
        </Calendar.WeekDaysHeader>
        <Calendar.Grid />
      </Calendar>
    </DayDetailsContext.Provider>
  );
}

export function DateCalendarField({ label = 'Choose date', onOpen, ...calendar }: DateCalendarProps & { label?: string; onOpen?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View className="gap-2">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="min-h-12 flex-row items-center gap-3 rounded-input border border-line bg-white px-3 py-2"
        onPress={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}>
        <Icon as={CalendarDays} className="text-primary" />
        <View className="min-w-0 flex-1">
          <Text weight={calendar.date ? 'medium' : 'semibold'} className={calendar.date ? 'text-xs text-muted' : 'text-sm'}>{label}</Text>
          {calendar.date ? <Text weight="bold" className="text-sm">{dateLabel(calendar.date)}</Text> : null}
        </View>
        <Icon as={ChevronDown} className="text-muted" />
      </Pressable>
      {open ? <DateCalendar {...calendar} onSelect={(date) => {
        calendar.onSelect(date);
        setOpen(false);
      }} /> : null}
    </View>
  );
}
