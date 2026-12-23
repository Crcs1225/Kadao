import { colors, diagonal, gradients } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { type PressableProps, type TextInputProps } from 'react-native';

import { cn } from '@/lib/cn';

import { Box,
  Badge as GBadge,
  BadgeText as GBadgeText,
  Card as GCard,
  Divider as GDivider,
  Input as GInput,
  InputField,
  InputSlot,
  Pressable,
  Spinner,
} from './gluestack';
import { enterStep, MotionView } from './motion';
import { FONT, Text } from './text';

/**
 * White card, 24 px radius, hairline border, soft shadow (gluestack Card). Pressable cards dip when pressed.
 * Pass `index` in lists so rows fade in one after another.
 */
export function Card({ children, className, onPress, index }: { children: ReactNode; className?: string; onPress?: () => void; index?: number }) {
  const base = cn('gap-0 p-5', className);
  const card = onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" className="data-[active=true]:scale-[0.98] data-[active=true]:opacity-90">
      <GCard className={base}>{children}</GCard>
    </Pressable>
  ) : (
    <GCard className={base}>{children}</GCard>
  );
  return index === undefined ? card : <MotionView entering={enterStep(Math.min(index, 6))}>{card}</MotionView>;
}

/** The two hero CTAs on Home: ride (blue→purple) and resort (pink→cream). */
export function GradientCard({ variant, children, onPress }: { variant: 'ride' | 'resort'; children: ReactNode; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="flex-1 data-[active=true]:scale-[0.98] data-[active=true]:opacity-90">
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

const BUTTON: Record<ButtonVariant, { box: string; text: string; spinner: 'white' | 'ink' | 'primary' }> = {
  primary: { box: 'bg-primary shadow-cta', text: 'text-white', spinner: 'white' },
  soft: { box: 'min-h-11 bg-primary-soft', text: 'text-primary', spinner: 'primary' },
  secondary: { box: 'bg-accent/40', text: 'text-on-accent', spinner: 'ink' },
  outline: { box: 'border border-line bg-white', text: 'text-ink', spinner: 'ink' },
  danger: { box: 'bg-danger', text: 'text-white', spinner: 'white' },
  ghost: { box: 'bg-transparent', text: 'text-primary', spinner: 'primary' },
};

const FADED: Partial<Record<ButtonVariant, string>> = {
  // opacity-100 cancels the 40% that the gluestack Pressable gives every disabled button.
  primary: 'bg-primary/60 data-[disabled=true]:opacity-100',
  danger: 'bg-danger/60 data-[disabled=true]:opacity-100',
};

/** "Mag-book" stays together: a line may break at a space, not at the hyphen. */
const wholeWords = (text: string) => text.replace(/(\p{L})-(?=\p{L})/gu, '$1\u2011');

export function Button({
  title,
  variant = 'primary',
  loading,
  disabled,
  icon,
  className,
  textClassName,
  ...props
}: PressableProps & {
  title: string;
  variant?: ButtonVariant;
  loading?: boolean;
  icon?: ReactNode;
  className?: string;
  textClassName?: string;
}) {
  const s = BUTTON[variant];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy: !!loading, disabled: !!off }}
      disabled={off}
      {...props}
      className={cn(
        'min-h-14 flex-row items-center justify-center gap-2 rounded-input px-5 py-3 data-[active=true]:scale-[0.98] data-[active=true]:opacity-90',
        // A filled button fades only its color: fading its white text too makes it unreadable.
        off && FADED[variant] ? FADED[variant] : s.box,
        off && !FADED[variant] && 'opacity-50',
        className,
      )}>
      {loading ? <Spinner tone={s.spinner} /> : (
        <>
          {icon}
          <Text weight="bold" className={cn('shrink text-center text-base', s.text, textClassName)}>
            {wholeWords(title)}
          </Text>
        </>
      )}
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
      className={cn(
        'min-h-10 justify-center rounded-3xl px-4 py-2 data-[active=true]:scale-95',
        selected ? 'bg-primary shadow-cta' : 'border border-line bg-white',
        disabled && 'opacity-40',
      )}>
      <Text weight="semibold" className={cn('text-center text-sm', selected ? 'text-white' : 'text-muted')}>
        {label}
      </Text>
    </Pressable>
  );
}

type BadgeTone = 'primary' | 'success' | 'warning' | 'neutral' | 'danger';
const BADGE: Record<BadgeTone, { box: string; text: string }> = {
  primary: { box: 'bg-primary-soft', text: 'text-primary' },
  success: { box: 'bg-success-soft', text: 'text-success' },
  warning: { box: 'bg-warning-soft', text: 'text-warning' },
  neutral: { box: 'bg-line', text: 'text-muted' },
  danger: { box: 'bg-danger-soft', text: 'text-danger' },
};

/** Status pill (gluestack Badge). */
export function Badge({ label, tone = 'primary', icon }: { label: string; tone?: BadgeTone; icon?: ReactNode }) {
  const t = BADGE[tone];
  return (
    <GBadge className={cn('max-w-full shrink-0 px-2.5', t.box)}>
      {icon}
      <GBadgeText numberOfLines={1} className={cn('text-[11px] uppercase tracking-wider', t.text)}>{label}</GBadgeText>
    </GBadge>
  );
}

/** Soft cream input with a hairline (so it shows on the cream page too), rounded 20 px; a blue border shows focus (design system: Input Fields, gluestack Input). `multiline` makes it a taller text area. */
export function Input({
  icon,
  right,
  className,
  multiline,
  ...props
}: TextInputProps & {
  icon?: ReactNode;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <GInput className={cn('border-faint/30 bg-cream shadow-none', multiline && 'h-auto min-h-24 items-start', className)}>
      {icon ? <InputSlot className={multiline ? 'pt-3.5' : undefined}>{icon}</InputSlot> : null}
      <InputField placeholderTextColor={colors.faint} aria-label={props.accessibilityLabel ?? props.placeholder} multiline={multiline} textAlignVertical={multiline ? 'top' : 'center'} {...props} style={[{ fontFamily: FONT.regular }, props.style]} className={cn('py-3 text-base', multiline && 'min-h-24')} />
      {right ? <InputSlot>{right}</InputSlot> : null}
    </GInput>
  );
}

export function IconBox({ children, tone = 'soft' }: { children: ReactNode; tone?: 'soft' | 'glass' | 'white' }) {
  const bg = tone === 'glass' ? 'bg-white/20' : tone === 'white' ? 'bg-white/60' : 'bg-accent/20';
  return <Box className={cn('h-11 w-11 items-center justify-center rounded-2xl', bg)}>{children}</Box>;
}

/** Hairline rule (gluestack Divider); pass `label` for an "or"-style divider with text in the middle. */
export function Divider({ label }: { label?: string }) {
  if (!label) return <GDivider className="my-3" />;
  return (
    <Box className="my-3 flex-row items-center gap-3">
      <GDivider className="flex-1" />
      <Text weight="semibold" className="text-xs uppercase tracking-wider text-faint">
        {label}
      </Text>
      <GDivider className="flex-1" />
    </Box>
  );
}
