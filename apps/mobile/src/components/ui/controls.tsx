import { colors, diagonal, gradients } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, TextInput, View, type PressableProps, type TextInputProps } from 'react-native';

import { cn } from '@/lib/cn';

import { Text } from './text';

/** White card, 24 px radius, hairline border, soft shadow. */
export function Card({ children, className, onPress }: { children: ReactNode; className?: string; onPress?: () => void }) {
  const base = cn('rounded-card border border-line bg-white p-5 shadow-soft', className);
  return onPress ? (
    <Pressable onPress={onPress} className={cn(base, 'active:opacity-90')}>
      {children}
    </Pressable>
  ) : (
    <View className={base}>{children}</View>
  );
}

/** The two hero CTAs on Home: ride (blue→purple) and resort (pink→cream). */
export function GradientCard({ variant, children, onPress }: { variant: 'ride' | 'resort'; children: ReactNode; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-1 active:opacity-90">
      <LinearGradient
        colors={[...gradients[variant]]}
        start={diagonal.start}
        end={diagonal.end}
        style={{
          height: 200,
          borderRadius: 32,
          padding: 20,
          justifyContent: 'space-between',
          borderWidth: variant === 'resort' ? 1 : 0,
          borderColor: colors.pink,
        }}>
        {children}
      </LinearGradient>
    </Pressable>
  );
}

type ButtonVariant = 'primary' | 'soft' | 'secondary' | 'outline' | 'danger' | 'ghost';

const BUTTON: Record<ButtonVariant, { box: string; text: string; spinner: string }> = {
  primary: { box: 'bg-primary shadow-cta', text: 'text-white', spinner: colors.white },
  soft: { box: 'min-h-11 bg-primary-soft', text: 'text-primary', spinner: colors.primary },
  secondary: { box: 'bg-cream', text: 'text-ink', spinner: colors.ink },
  outline: { box: 'border border-line bg-white', text: 'text-ink', spinner: colors.ink },
  danger: { box: 'bg-danger', text: 'text-white', spinner: colors.white },
  ghost: { box: 'bg-transparent', text: 'text-primary', spinner: colors.primary },
};

export function Button({
  title,
  variant = 'primary',
  loading,
  disabled,
  icon,
  className,
  ...props
}: PressableProps & { title: string; variant?: ButtonVariant; loading?: boolean; icon?: ReactNode; className?: string }) {
  const s = BUTTON[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      {...props}
      className={cn('min-h-14 flex-row items-center justify-center gap-2 rounded-input px-5 py-2 active:opacity-85', s.box, off && 'opacity-50', className)}>
      {loading ? <ActivityIndicator color={s.spinner} /> : icon}
      {/* Long or translated titles wrap: both lines stay centered, beside the icon. */}
      <Text weight="bold" className={cn('shrink text-center text-base', s.text)}>
        {title}
      </Text>
    </Pressable>
  );
}

export function Chip({ label, selected, disabled, onPress }: { label: string; selected?: boolean; disabled?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      className={cn('min-h-11 justify-center rounded-full border px-4 active:opacity-80', selected ? 'border-primary bg-primary' : 'border-faint/30 bg-white', disabled && 'opacity-40')}>
      <Text weight="semibold" className={cn('text-center text-sm', selected ? 'text-white' : 'text-muted')}>
        {label}
      </Text>
    </Pressable>
  );
}

type BadgeTone = 'primary' | 'success' | 'warning' | 'neutral' | 'danger';
const BADGE: Record<BadgeTone, string> = {
  primary: 'bg-primary-soft text-primary',
  success: 'bg-success-soft text-success',
  warning: 'bg-warning-soft text-warning',
  neutral: 'bg-line text-muted',
  danger: 'bg-danger-soft text-danger',
};

export function Badge({ label, tone = 'primary', icon }: { label: string; tone?: BadgeTone; icon?: ReactNode }) {
  const [bg, fg] = BADGE[tone].split(' ');
  return (
    <View className={cn('flex-row items-center gap-1 self-start rounded-full px-2.5 py-1', bg)}>
      {icon}
      <Text weight="bold" className={cn('text-[10px] uppercase tracking-wider', fg)}>
        {label}
      </Text>
    </View>
  );
}

/** White box with an outline that turns blue while typing. `multiline` makes it a taller text area. */
export function Input({ icon, right, className, multiline, onFocus, onBlur, ...props }: TextInputProps & { icon?: ReactNode; right?: ReactNode; className?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View className={cn('flex-row gap-3 rounded-field border bg-white px-4', multiline ? 'min-h-24 items-start' : 'min-h-14 items-center', focused ? 'border-primary' : 'border-faint/40', className)}>
      {icon}
      <TextInput
        placeholderTextColor={colors.muted}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        {...props}
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        style={{ outlineWidth: 0 }}
        className={cn('flex-1 py-3 font-sans text-base text-ink', multiline && 'min-h-24')}
      />
      {right}
    </View>
  );
}

export function IconBox({ children, tone = 'soft' }: { children: ReactNode; tone?: 'soft' | 'glass' | 'white' }) {
  const bg = tone === 'glass' ? 'bg-white/20' : tone === 'white' ? 'bg-white/60' : 'bg-accent/20';
  return <View className={cn('h-11 w-11 items-center justify-center rounded-2xl', bg)}>{children}</View>;
}

export function Divider() {
  return <View className="my-3 h-px bg-line" />;
}
