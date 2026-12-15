import { colors } from '@kadao/ui';
import { Check, Minus, Moon, Plus, Search, Star, Sun, Sunrise, Trash2, X, type LucideIcon } from 'lucide-react-native';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { Pressable, Box } from './gluestack';

import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';
import { clockLabel, halfHours } from '@/lib/time';

import { Chip } from './controls';
import { Text } from './text';

/** What went wrong, read out by screen readers. Nothing when there is no error. */
export function ErrorText({ children, className }: { children?: string | null; className?: string }) {
  if (!children) return null;
  return (
    <Box accessibilityRole="alert" className={cn('rounded-2xl bg-danger-soft px-4 py-3', className)}>
      <Text weight="medium" className="text-sm text-danger">{children}</Text>
    </Box>
  );
}

/** A quiet action shown as text ("Forgot password?"), with a full-size touch area. */
export function TextButton({ title, icon, tone = 'primary', disabled, onPress }: { title: string; icon?: ReactNode; tone?: 'primary' | 'muted' | 'danger'; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} className={cn('min-h-11 flex-row items-center justify-center gap-2 px-2 py-1.5 active:opacity-60', disabled && 'opacity-40')}>
      {icon}
      <Text weight="semibold" className={cn('text-center text-sm', tone === 'primary' ? 'text-primary' : tone === 'danger' ? 'text-danger' : 'text-muted')}>{title}</Text>
    </Pressable>
  );
}

type SearchProps = { placeholder: string; value: string; onChangeText: (text: string) => void; onSubmit?: () => void; ref?: Ref<ComponentRef<typeof TextInput>> };

/** The search box of every list: white on the page, with a button to clear it. */
export function SearchBar({ placeholder, value, onChangeText, onSubmit, ref }: SearchProps) {
  const t = useT();
  const [focused, setFocused] = useState(false);
  return (
    <Box className={cn('min-h-14 flex-row items-center gap-3 rounded-full border-2 bg-white pl-5 pr-2 shadow-soft', focused ? 'border-primary' : 'border-white')}>
      <Search size={20} color={colors.primary} />
      <TextInput
        ref={ref}
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmitEditing={onSubmit}
        autoCorrect={false}
        returnKeyType="search"
        maxLength={80}
        style={{ outlineWidth: 0 }}
        className="flex-1 py-3 font-sans text-base text-ink"
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Clear search')} onPress={() => onChangeText('')} className="h-11 w-11 items-center justify-center rounded-full active:bg-cream">
          <X size={18} color={colors.muted} />
        </Pressable>
      ) : <Box className="w-2" />}
    </Box>
  );
}

/** Looks like the search box but opens the page that searches (Home). */
export function SearchLink({ placeholder, onPress }: { placeholder: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="search" accessibilityLabel={placeholder} onPress={onPress} className="min-h-14 flex-row items-center gap-3 rounded-full bg-white px-5 shadow-soft active:opacity-90">
      <Search size={20} color={colors.primary} />
      <Text className="flex-1 text-base text-muted" numberOfLines={1}>{placeholder}</Text>
    </Pressable>
  );
}

/** Fewer / more. `trash`: going below one removes the thing (a dish in the cart). */
export function Stepper({ label, value, min = 0, max, onChange, trash }: { label: string; value: number; min?: number; max: number; onChange: (n: number) => void; trash?: boolean }) {
  const t = useT();
  const Less = trash && value === 1 ? Trash2 : Minus;
  return (
    <Box className="flex-row items-center gap-1">
      <Pressable accessibilityRole="button" accessibilityLabel={t('Fewer: {what}', { what: label })} disabled={value <= min} onPress={() => onChange(value - 1)} className={cn('h-11 w-11 items-center justify-center rounded-full bg-primary-soft active:opacity-70', value <= min && 'opacity-40')}>
        <Less size={18} color={trash && value === 1 ? colors.danger : colors.primary} />
      </Pressable>
      <Text weight="extrabold" accessibilityLabel={`${value} ${label}`} className="min-w-8 text-center text-lg">{value}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('More: {what}', { what: label })} disabled={value >= max} onPress={() => onChange(value + 1)} className={cn('h-11 w-11 items-center justify-center rounded-full bg-primary active:opacity-70', value >= max && 'opacity-40')}>
        <Plus size={18} color={colors.white} />
      </Pressable>
    </Box>
  );
}

const WEEKDAY = new Intl.DateTimeFormat('en-PH', { weekday: 'short', timeZone: 'UTC' });
const MONTH = new Intl.DateTimeFormat('en-PH', { month: 'short', timeZone: 'UTC' });

/** Two or three choices side by side, one always on. */
export function Segmented<T extends string | number>({ options, value, disabled, onChange }: { options: { id: T; label: string; Icon?: LucideIcon }[]; value: T; disabled?: boolean; onChange: (id: T) => void }) {
  return (
    <Box accessibilityRole="tablist" className="flex-row rounded-full bg-cream p-1">
      {options.map(({ id, label, Icon }) => (
        <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: id === value, disabled }} disabled={disabled} onPress={() => { if (id !== value) onChange(id); }} className={cn('min-h-11 flex-1 flex-row items-center justify-center gap-1 rounded-full px-1', id === value && 'bg-white shadow-soft')}>
          {Icon ? <Icon size={15} color={id === value ? colors.primary : colors.muted} /> : null}
          <Text weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className={cn('shrink', Icon ? 'text-xs' : 'text-sm', id === value ? 'text-primary' : 'text-muted')}>{label}</Text>
        </Pressable>
      ))}
    </Box>
  );
}

const CODE_LENGTH = 6;

/** A 6-digit code in six boxes. Takes a pasted or suggested code, and reports when the last digit is in. */
export function CodeInput({ label, value, onChange, onComplete, disabled }: { label: string; value: string; onChange: (code: string) => void; onComplete: (code: string) => void; disabled?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <Box className="h-16">
      <Box className="flex-1 flex-row gap-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <Box key={i} className={cn('flex-1 items-center justify-center rounded-2xl border-2 bg-white', focused && i === Math.min(value.length, CODE_LENGTH - 1) ? 'border-primary' : value[i] ? 'border-primary/40' : 'border-faint/40')}>
            <Text weight="extrabold" className="text-2xl">{value[i] ?? ''}</Text>
          </Box>
        ))}
      </Box>
      {/* One real field over the boxes: the keyboard, paste and the phone's code suggestion work as usual. */}
      <TextInput
        accessibilityLabel={label}
        value={value}
        editable={!disabled}
        autoFocus
        caretHidden
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={CODE_LENGTH + 2}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChangeText={(text) => {
          const digits = text.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH);
          onChange(digits);
          if (digits.length === CODE_LENGTH && digits !== value) onComplete(digits);
        }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.01, outlineWidth: 0 }}
      />
    </Box>
  );
}

/** Days ("YYYY-MM-DD") as small calendar cards. `note` says why a day cannot be chosen ("Closed"). */
export function DayPicker({ days, value, onChange, note }: { days: string[]; value: string; onChange: (day: string) => void; note?: (day: string) => string | null }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-2 pr-2">
      {days.map((day) => {
        const date = new Date(`${day}T00:00:00Z`);
        const off = note?.(day) ?? null;
        const selected = day === value;
        return (
          <Pressable
            key={day}
            accessibilityRole="radio"
            accessibilityLabel={`${WEEKDAY.format(date)} ${MONTH.format(date)} ${date.getUTCDate()}${off ? `, ${off}` : ''}`}
            accessibilityState={{ selected, disabled: off !== null }}
            disabled={off !== null}
            onPress={() => onChange(day)}
            className={cn('min-h-20 w-16 items-center justify-center rounded-2xl border active:opacity-80', selected ? 'border-primary bg-primary' : 'border-line bg-white', off !== null && 'opacity-50')}>
            <Text weight="semibold" className={cn('text-xs', selected ? 'text-white' : 'text-muted')}>{WEEKDAY.format(date)}</Text>
            <Text weight="extrabold" className={cn('text-xl', selected && 'text-white')}>{date.getUTCDate()}</Text>
            <Text className={cn('text-[11px]', selected ? 'text-white' : 'text-muted')}>{off ?? MONTH.format(date)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const PARTS = [
  { label: 'Morning', Icon: Sunrise, times: halfHours(6, 12) },
  { label: 'Afternoon', Icon: Sun, times: halfHours(12, 18) },
  { label: 'Evening', Icon: Moon, times: halfHours(18, 22) },
] as const;

/** A time of day ("18:30") by tapping: part of the day, then "6:30 PM". Nothing to type. */
export function TimePicker({ value, onChange, isOff }: { value: string; onChange: (time: string) => void; isOff?: (time: string) => boolean }) {
  const t = useT();
  const [part, setPart] = useState(() => Math.max(0, PARTS.findIndex((p) => p.times.includes(value))));
  return (
    <Box className="gap-3">
      <Segmented options={PARTS.map((p, i) => ({ id: i, label: t(p.label), Icon: p.Icon }))} value={part} onChange={setPart} />
      <Box className="flex-row flex-wrap gap-2">
        {PARTS[part]!.times.map((time) => <Chip key={time} label={clockLabel(time)} selected={time === value} disabled={isOff?.(time)} onPress={() => onChange(time)} />)}
      </Box>
    </Box>
  );
}

/** One choice in a list (place, payment method, room). */
export function SelectRow({ title, detail, icon, selected, onPress }: { title: string; detail?: string; icon?: ReactNode; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: selected, selected }} onPress={onPress} className={cn('min-h-14 flex-row items-center gap-3 rounded-field border px-4 py-3 active:opacity-80', selected ? 'border-primary bg-primary-soft' : 'border-line bg-white')}>
      {icon}
      <Box className="flex-1">
        <Text weight="semibold">{title}</Text>
        {detail ? <Text className="text-xs text-muted">{detail}</Text> : null}
      </Box>
      <Box className={cn('h-6 w-6 items-center justify-center rounded-full border-2', selected ? 'border-primary bg-primary' : 'border-line')}>
        {selected ? <Check size={14} color={colors.white} /> : null}
      </Box>
    </Pressable>
  );
}

/** Five stars, to show a rating or give one. */
export function StarRating({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  const t = useT();
  return (
    <Box className="flex-row gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} disabled={!onChange} accessibilityRole="button" accessibilityLabel={t('{n} of 5 stars', { n })} accessibilityState={{ selected: n === value }} onPress={() => onChange?.(n)} className="h-11 w-11 items-center justify-center active:opacity-70">
          <Star size={32} color={colors.star} fill={n <= value ? colors.star : 'transparent'} />
        </Pressable>
      ))}
    </Box>
  );
}
