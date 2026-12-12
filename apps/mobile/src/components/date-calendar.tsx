import { createCalendar, type ICalendarProps } from '@gluestack-ui/core/calendar/creator';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { createContext, useContext, useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, Text as NativeText, View } from 'react-native';

import { Icon, Text } from '@/components/ui';
import { cn } from '@/lib/cn';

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

type DateCalendarProps = {
  date?: string;
  firstDate: string;
  lastDate: string;
  onSelect: (date: string) => void;
  isDateDisabled?: (date: string) => boolean;
  dayDetails?: DayDetails;
};

export function DateCalendar({ date, firstDate, lastDate, onSelect, isDateDisabled, dayDetails }: DateCalendarProps) {
  const minDate = calendarDate(firstDate);
  const selectedDate = date ? calendarDate(date) : undefined;
  const initialDate = date && selectedDate && selectedDate >= minDate && date <= lastDate ? selectedDate : minDate;
  const initialMonth = new Date(initialDate.getFullYear(), initialDate.getMonth(), 1);
  return (
    <DayDetailsContext.Provider value={dayDetails}>
      <Calendar
        value={selectedDate}
        minDate={minDate}
        maxDate={calendarDate(lastDate)}
        disabledDates={isDateDisabled ? (day) => isDateDisabled(dateKey(day)) : undefined}
        initialMonth={initialMonth}
        enableAnimation={false}
        className="rounded-input border border-line p-2"
        onDayPress={(value) => onSelect(dateKey(value))}
        renderDay={(day, state) => (
          dayDetails?.(dateKey(day))?.content ?? <View className={cn('h-8 w-8 items-center justify-center rounded-full', state.isSelected && 'bg-primary')}>
            <Text
              weight={state.isSelected ? 'bold' : 'medium'}
              className={cn('text-sm', state.isSelected ? 'text-white' : (state.isDisabled || state.isOutsideMonth) && 'text-muted opacity-60')}>
              {day.getDate()}
            </Text>
          </View>
        )}>
        <Calendar.Header className="flex-row items-center justify-between">
          <Calendar.HeaderPrevButton accessibilityRole="button" accessibilityLabel="Previous month" className="h-11 w-11 items-center justify-center disabled:opacity-30">
            <Icon as={ChevronLeft} className="text-primary" />
          </Calendar.HeaderPrevButton>
          <Calendar.HeaderTitle className="font-bold text-ink" />
          <Calendar.HeaderNextButton accessibilityRole="button" accessibilityLabel="Next month" className="h-11 w-11 items-center justify-center disabled:opacity-30">
            <Icon as={ChevronRight} className="text-primary" />
          </Calendar.HeaderNextButton>
        </Calendar.Header>
        <Calendar.WeekDaysHeader className="flex-row py-2">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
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
        className="min-h-12 flex-row items-center gap-3 rounded-input border border-line px-3"
        onPress={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}>
        <Icon as={CalendarDays} className="text-primary" />
        <Text weight="semibold" className="flex-1 text-sm">{calendar.date ? dateLabel(calendar.date) : label}</Text>
        <Icon as={ChevronDown} className="text-muted" />
      </Pressable>
      {open ? <DateCalendar {...calendar} onSelect={(date) => {
        calendar.onSelect(date);
        setOpen(false);
      }} /> : null}
    </View>
  );
}
