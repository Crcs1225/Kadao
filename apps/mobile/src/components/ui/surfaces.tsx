import { colors, diagonal, gradients } from '@kadao/ui';
import { BlurView } from 'expo-blur';
import { Image, type ImageSource } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { Check, ChevronLeft, Minus, Plus, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import Animated, { interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';

import { Card } from './controls';
import {
  Icon,
  ImageViewer,
  ImageViewerCloseButton,
  ImageViewerContent,
  ImageViewerCounter,
  ImageViewerNavigation,
  ImageViewerTrigger,
  Pressable,
  Progress,
  ProgressFilledTrack,
  Spinner,
} from './gluestack';
import { enterStep, MotionView } from './motion';
import { Text } from './text';

/**
 * Frosted glass container: blurred backdrop, milky white fill and a bright hairline.
 * Use it over photos and gradients (hero panels, floating buttons), or on cream for a light highlight.
 */
export function GlassCard({
  children,
  className,
  style,
  intensity = 40,
  tone = 'light',
}: {
  children: ReactNode;
  className?: string;
  style?: ViewStyle;
  intensity?: number;
  /** light: milky white glass (on photos). clear: barely-there glass (on gradients). */
  tone?: 'light' | 'clear';
}) {
  return (
    <View className={cn('overflow-hidden rounded-card border', tone === 'light' ? 'border-white/70' : 'border-white/30', className)} style={style}>
      <BlurView intensity={intensity} tint="light" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
      <View className={cn('absolute inset-0', tone === 'light' ? 'bg-white/60' : 'bg-white/15')} />
      {children}
    </View>
  );
}

/** Small glass pill for labels over photos (rating, status, price). */
export function GlassPill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <GlassCard intensity={30} className={cn('self-start rounded-full', className)}>
      <View className="flex-row items-center gap-1.5 px-3 py-1.5">{children}</View>
    </GlassCard>
  );
}

/** Round glass back button that floats over a photo. */
export function GlassBackButton({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={onPress ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
      className="data-[active=true]:scale-95">
      <GlassCard intensity={30} className="h-11 w-11 items-center justify-center rounded-full">
        <Icon as={ChevronLeft} size="xl" className="text-ink" />
      </GlassCard>
    </Pressable>
  );
}

type HeroProps = {
  image?: ImageSource | string | null;
  Icon?: LucideIcon;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  chips?: ReactNode;
  right?: ReactNode;
  onBack?: () => void;
  gradient?: keyof typeof gradients;
};

const COVER = 260;

/**
 * Detail page header: full-width cover photo (or a gradient with a big icon when there is no photo),
 * glass back button, and a glass title panel that overlaps the cover's bottom edge.
 * With `scrollY` the cover drifts in parallax and stretches when pulled down (see DetailScreen).
 */
export function DetailHero({
  image,
  Icon: FallbackIcon,
  eyebrow,
  title,
  subtitle,
  chips,
  right,
  onBack,
  gradient = 'ride',
  scrollY,
}: HeroProps & { scrollY?: SharedValue<number> }) {
  const insets = useSafeAreaInsets();
  const height = COVER + insets.top;
  const fallback = useSharedValue(0);
  const y = scrollY ?? fallback;
  const coverStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value < 0 ? y.value / 2 : y.value * 0.45 }, { scale: y.value < 0 ? 1 + -y.value / height : 1 }],
  }));
  return (
    <View className="mb-2">
      <View style={{ height }} className="overflow-hidden rounded-b-section bg-primary-soft">
        <Animated.View style={[{ position: 'absolute', top: 0, left: 0, right: 0, height }, coverStyle]}>
          {image ? (
            <Image source={image} style={{ width: '100%', height: '100%' }} contentFit="cover" />
          ) : (
            <LinearGradient colors={[...gradients[gradient]]} start={diagonal.start} end={diagonal.end} style={{ flex: 1 }}>
              {FallbackIcon ? (
                <View className="flex-1 items-center justify-center opacity-90">
                  <FallbackIcon size={84} color={colors.white} strokeWidth={1.4} />
                </View>
              ) : null}
            </LinearGradient>
          )}
        </Animated.View>
        <LinearGradient
          colors={['rgba(17,24,39,0.35)', 'transparent']}
          locations={[0, 0.5]}
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
        />
        <View className="flex-row items-center justify-between px-6" style={{ paddingTop: insets.top + 12 }}>
          <GlassBackButton onPress={onBack} />
          {right}
        </View>
      </View>
      <MotionView entering={enterStep(0)} className="-mt-16 px-6">
        <GlassCard intensity={50} className="rounded-card-lg shadow-soft">
          <View className="gap-1.5 p-5">
            {eyebrow ? (
              <Text weight="bold" className="text-xs uppercase tracking-widest text-primary">
                {eyebrow}
              </Text>
            ) : null}
            <Text weight="extrabold" className="text-2xl leading-8 tracking-tight">
              {title}
            </Text>
            {subtitle ? <Text className="text-sm leading-5 text-muted">{subtitle}</Text> : null}
            {chips ? <View className="mt-1.5 flex-row flex-wrap items-center gap-2">{chips}</View> : null}
          </View>
        </GlassCard>
      </MotionView>
    </View>
  );
}

/**
 * Business-profile page (stays, restaurants, tours, guides): the cover drifts in parallax and stretches when pulled,
 * then condenses into a frosted bar with the name as you scroll. `tabs` sit right under the title panel.
 * `wrapHero` lets the caller wrap the cover (e.g. in a PhotoViewer so tapping it opens the gallery).
 */
export function DetailScreen({
  hero,
  footer,
  tabs,
  wrapHero,
  children,
}: {
  hero: HeroProps;
  footer?: ReactNode;
  tabs?: ReactNode;
  wrapHero?: (heroNode: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [COVER - 120, COVER - 60], [0, 1], 'clamp') }));
  const heroNode = <DetailHero {...hero} scrollY={scrollY} />;
  return (
    <View className="flex-1 bg-cream">
      <Animated.ScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
        {wrapHero ? wrapHero(heroNode) : heroNode}
        {tabs ? <View className="px-6 pb-2 pt-3">{tabs}</View> : null}
        {children}
      </Animated.ScrollView>

      {/* Compact bar: fades in as the cover scrolls away. */}
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', top: 0, left: 0, right: 0 }, barStyle]}>
        <GlassCard intensity={60} className="rounded-none border-0 border-b border-line">
          <View className="flex-row items-center gap-3 px-6 pb-3" style={{ paddingTop: insets.top + 8 }}>
            <GlassBackButton onPress={hero.onBack} />
            <Text weight="bold" numberOfLines={1} className="flex-1 text-lg">
              {hero.title}
            </Text>
          </View>
        </GlassCard>
      </Animated.View>

      {footer ? (
        <View className="border-t border-line bg-white px-6 pt-4" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const SECTION_TONE = {
  primary: { box: 'bg-primary-soft', icon: 'text-primary' },
  success: { box: 'bg-success-soft', icon: 'text-success' },
  warning: { box: 'bg-warning-soft', icon: 'text-warning' },
  danger: { box: 'bg-danger-soft', icon: 'text-danger' },
  accent: { box: 'bg-accent', icon: 'text-ink' },
  pink: { box: 'bg-pink', icon: 'text-ink' },
} as const;

/** Titled white card with an icon tile: groups related fields or facts. */
export function SectionCard({
  Icon: SectionIcon,
  title,
  hint,
  right,
  tone = 'primary',
  index,
  className,
  children,
}: {
  Icon?: LucideIcon;
  title: string;
  hint?: string;
  right?: ReactNode;
  tone?: keyof typeof SECTION_TONE;
  index?: number;
  className?: string;
  children: ReactNode;
}) {
  const t = SECTION_TONE[tone];
  return (
    <Card index={index} className={cn('gap-3', className)}>
      <View className="mb-0.5 flex-row items-center gap-3">
        {SectionIcon ? (
          <View className={cn('h-9 w-9 items-center justify-center rounded-input', t.box)}>
            <Icon as={SectionIcon} size="md" className={t.icon} />
          </View>
        ) : null}
        <Text weight="bold" className="flex-1 text-base">
          {title}
        </Text>
        {hint ? <Text className="text-xs text-faint">{hint}</Text> : null}
        {right}
      </View>
      {children}
    </Card>
  );
}

/** Selectable row with a radio dot: destinations, rooms, payment methods. */
export function OptionRow({
  title,
  detail,
  leading,
  trailing,
  selected,
  disabled,
  onPress,
}: {
  title: string;
  detail?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      className={cn(
        'min-h-16 flex-row items-center gap-4 rounded-field border px-4 py-3 data-[active=true]:scale-[0.99]',
        selected ? 'border-primary bg-primary-soft' : 'border-line bg-white',
        disabled && 'opacity-50',
      )}>
      {leading}
      <View className="min-w-0 flex-1">
        <Text weight="bold">{title}</Text>
        {detail ? <Text className="text-xs text-muted">{detail}</Text> : null}
      </View>
      {trailing}
      <View className={cn('h-6 w-6 items-center justify-center rounded-full border-2', selected ? 'border-primary bg-primary' : 'border-line bg-white')}>
        {selected ? <Icon as={Check} size="xs" className="text-white" /> : null}
      </View>
    </Pressable>
  );
}

/** − value + control for nights, people and dish counts. */
export function Stepper({
  value,
  onChange,
  min = 0,
  max = 99,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  label: string;
}) {
  return (
    <View className="flex-row items-center gap-1 rounded-full border border-line bg-white p-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Fewer ${label}`}
        disabled={value <= min}
        onPress={() => onChange(Math.max(min, value - 1))}
        className={cn('h-9 w-9 items-center justify-center rounded-full bg-cream data-[active=true]:scale-90', value <= min && 'opacity-40')}>
        <Icon as={Minus} size="sm" className="text-ink" />
      </Pressable>
      <Text weight="extrabold" className="min-w-8 text-center text-base" accessibilityLabel={`${value} ${label}`}>
        {value}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`More ${label}`}
        disabled={value >= max}
        onPress={() => onChange(Math.min(max, value + 1))}
        className={cn('h-9 w-9 items-center justify-center rounded-full bg-primary data-[active=true]:scale-90', value >= max && 'opacity-40')}>
        <Icon as={Plus} size="sm" className="text-white" />
      </Pressable>
    </View>
  );
}

/** Progress through a flow (gluestack Progress), with the step names under it. */
export function StatusSteps({ steps, current, tone = 'primary' }: { steps: string[]; current: number; tone?: 'primary' | 'success' | 'danger' }) {
  const pct = steps.length > 1 ? (Math.max(0, Math.min(current, steps.length - 1)) / (steps.length - 1)) * 100 : 100;
  const fill = tone === 'success' ? 'bg-success' : tone === 'danger' ? 'bg-danger' : 'bg-primary';
  return (
    <View className="gap-2" accessibilityLabel={`Step ${current + 1} of ${steps.length}: ${steps[current] ?? ''}`}>
      <View style={{ marginHorizontal: steps.length > 1 ? `${50 / steps.length}%` : 0 }}>
        <Progress value={pct} className="h-2 bg-line">
          <ProgressFilledTrack className={fill} />
        </Progress>
      </View>
      <View className="flex-row">
        {steps.map((s, i) => (
          <Text key={s} weight={i === current ? 'bold' : 'medium'} className={cn('flex-1 text-center text-[11px]', i <= current ? 'text-ink' : 'text-faint')}>
            {s}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Label on the left, value on the right. */
export function SummaryRow({ label, value, strong, hint, alignBaseline }: {
  label: string; value: string; strong?: boolean; hint?: string; alignBaseline?: boolean;
}) {
  return (
    <View className={cn('flex-row justify-between gap-3 py-1', alignBaseline ? 'items-baseline' : 'items-start')}>
      <View className="flex-1">
        <Text weight={strong ? 'bold' : 'medium'} className={strong ? 'text-base' : 'text-sm text-muted'}>
          {label}
        </Text>
        {hint ? <Text className="text-xs text-faint">{hint}</Text> : null}
      </View>
      <Text weight={strong ? 'extrabold' : 'semibold'} className={strong ? 'text-xl text-primary' : 'text-sm'}>
        {value}
      </Text>
    </View>
  );
}

/**
 * Tap to view full screen (gluestack ImageViewer): swipe between photos, pinch to zoom, close with ✕.
 * Wrap the thumbnail or hero photo; `images` are remote URLs.
 */
export function PhotoViewer({ images, children, initialIndex = 0 }: { images: { url: string; alt?: string }[]; children: ReactNode; initialIndex?: number }) {
  if (images.length === 0) return <>{children}</>;
  return (
    <ImageViewer images={images} initialIndex={initialIndex}>
      <ImageViewerTrigger>{children}</ImageViewerTrigger>
      <ImageViewerContent>
        <ImageViewerCloseButton />
        {images.length > 1 ? <ImageViewerNavigation /> : null}
        {images.length > 1 ? <ImageViewerCounter /> : null}
      </ImageViewerContent>
    </ImageViewer>
  );
}

/** Centred spinner with a short line (gluestack Spinner), for detail pages while they load. */
export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  return (
    <View className="items-center gap-3 py-16" accessibilityLiveRegion="polite">
      <GlassCard className="h-16 w-16 items-center justify-center rounded-full shadow-soft">
        <Spinner size="large" />
      </GlassCard>
      <Text weight="semibold" className="text-sm text-muted">
        {label}
      </Text>
    </View>
  );
}

/**
 * iOS-style page: a large title that fades into a frosted header bar as you scroll (settings/notifications pattern).
 * `right` sits beside the large title; `sticky` (e.g. tabs) pins under the bar.
 */
export function LargeTitleScreen({
  title,
  subtitle,
  right,
  sticky,
  back,
  onEndReached,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  sticky?: ReactNode;
  back?: boolean;
  onEndReached?: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const largeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [0, 40], [1, 0], 'clamp'),
    transform: [{ scale: interpolate(scrollY.value, [-120, 0], [1.1, 1], 'clamp') }],
  }));
  const barStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [20, 50], [0, 1], 'clamp') }));
  return (
    <View className="flex-1 bg-cream">
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={sticky ? [1] : undefined}
        style={{ marginTop: insets.top + 44 }}
        contentContainerStyle={{ paddingTop: 8, paddingBottom: 32 }}
        onMomentumScrollEnd={(e) => {
          const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
          if (onEndReached && layoutMeasurement.height + contentOffset.y >= contentSize.height - 600) onEndReached();
        }}>
        <Animated.View style={[{ transformOrigin: 'left center' }, largeStyle]}>
          <View className="flex-row items-end justify-between gap-3 px-6 pb-2">
            <View className="min-w-0 flex-1">
              <Text weight="extrabold" className="text-[34px] leading-[41px] tracking-tight">
                {title}
              </Text>
              {subtitle ? <Text className="mt-0.5 text-sm text-muted">{subtitle}</Text> : null}
            </View>
            {right}
          </View>
        </Animated.View>
        {sticky ? <View className="bg-cream px-6 py-3">{sticky}</View> : null}
        {children}
      </Animated.ScrollView>

      <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0 }}>
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }, barStyle]}>
          <GlassCard intensity={60} className="flex-1 rounded-none border-0 border-b border-line">
            <View />
          </GlassCard>
        </Animated.View>
        <View className="h-11 flex-row items-center px-4" style={{ marginTop: insets.top }}>
          {back ? <GlassBackButton /> : <View className="w-11" />}
          <Animated.View style={[{ flex: 1, alignItems: 'center' }, barStyle]}>
            <Text weight="bold" className="text-[17px]">
              {title}
            </Text>
          </Animated.View>
          <View className="w-11" />
        </View>
      </View>
    </View>
  );
}

/** Earnings-style hero for the work apps: big figure on a gradient, two glass sub-stats under it. */
export function StatHero({
  label,
  value,
  stats,
  Icon: HeroIcon,
  gradient = 'ride',
}: {
  label: string;
  value: string;
  stats?: { label: string; value: string }[];
  Icon?: LucideIcon;
  gradient?: keyof typeof gradients;
}) {
  return (
    <MotionView entering={enterStep(0)}>
      <LinearGradient colors={[...gradients[gradient]]} start={diagonal.start} end={diagonal.end} style={{ borderRadius: 28, overflow: 'hidden' }}>
        <View className="gap-1 p-5">
          <View className="flex-row items-center gap-2">
            {HeroIcon ? <Icon as={HeroIcon} size="md" className="text-white" /> : null}
            <Text weight="semibold" className="text-xs uppercase tracking-widest text-white/80">
              {label}
            </Text>
          </View>
          <Text weight="extrabold" className="text-4xl tracking-tight text-white">
            {value}
          </Text>
        </View>
        {stats?.length ? (
          <View className="flex-row gap-2 px-3 pb-3">
            {stats.map((s) => (
              <GlassCard key={s.label} tone="clear" intensity={25} className="flex-1 rounded-field">
                <View className="px-3 py-2.5">
                  <Text className="text-[11px] text-white/80">{s.label}</Text>
                  <Text weight="extrabold" className="text-lg text-white">
                    {s.value}
                  </Text>
                </View>
              </GlassCard>
            ))}
          </View>
        ) : null}
      </LinearGradient>
    </MotionView>
  );
}
