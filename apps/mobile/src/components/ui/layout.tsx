import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';

import { Icon, Pressable } from './gluestack';
import { enterStep, MotionView } from './motion';
import { Text } from './text';

/** Cream page with safe-area top padding, scrolling body and an optional sticky footer. */
export function Screen({
  children,
  footer,
  header,
  scroll = true,
  className,
  onEndReached,
  bleed,
}: {
  children: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  className?: string;
  /** Lazy loading: called when the user scrolls near the end (load the next page of a list). */
  onEndReached?: () => void;
  /** Content starts under the status bar (detail pages with a photo header). */
  bleed?: boolean;
}) {
  const insets = useSafeAreaInsets();
  // Fire once per content height, so one scroll near the end loads one page.
  const firedAt = useRef(-1);
  const canLoadMore = Boolean(onEndReached);
  useEffect(() => {
    if (!canLoadMore) firedAt.current = -1;
  }, [canLoadMore]);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!onEndReached) return;
    const { layoutMeasurement, contentOffset, contentSize } = e.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y >= contentSize.height - 600 && firedAt.current !== contentSize.height) {
      firedAt.current = contentSize.height;
      onEndReached();
    }
  };
  return (
    <View className="flex-1 bg-cream" style={{ paddingTop: bleed ? 0 : insets.top }}>
      {header}
      {scroll ? (
        <ScrollView
          className="flex-1"
          contentContainerClassName={cn('pb-8', className)}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onScroll={onEndReached ? onScroll : undefined}
          scrollEventThrottle={onEndReached ? 200 : undefined}>
          {children}
        </ScrollView>
      ) : (
        <View className={cn('flex-1', className)}>{children}</View>
      )}
      {footer ? (
        <View className="border-t border-line bg-white px-6 pt-4" style={{ paddingBottom: Math.max(insets.bottom, 16) }}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

/** Minimal header: back button + title + optional right action. */
export function Header({ title, titleContent, right, onBack }: { title: string; titleContent?: ReactNode; right?: ReactNode; onBack?: () => void }) {
  return (
    <View className="flex-row items-center justify-between px-6 pb-4 pt-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        className="h-11 w-11 items-center justify-center rounded-full border border-line bg-white shadow-soft data-[active=true]:scale-95">
        <Icon as={ChevronLeft} size="xl" className="text-ink" />
      </Pressable>
      {titleContent ? <View className="min-w-0 flex-1 pl-3">{titleContent}</View> : (
        <Text weight="bold" numberOfLines={1} className="flex-1 px-3 text-center text-lg">{title}</Text>
      )}
      {!titleContent || right ? <View className="h-11 min-w-11 items-end justify-center">{right}</View> : null}
    </View>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <View className="mb-4 flex-row items-center justify-between px-6">
      <Text weight="bold" className="text-lg">
        {title}
      </Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text weight="semibold" className="text-sm text-primary">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Big title for a tab screen, with an optional line under it and an action on the right. */
export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <MotionView entering={enterStep(0)} className="flex-row items-end justify-between gap-3 px-6 pt-6">
      <View className="min-w-0 flex-1">
        <Text weight="extrabold" className="text-[28px] leading-9 tracking-tight">
          {title}
        </Text>
        {subtitle ? <Text className="mt-1 text-sm text-muted">{subtitle}</Text> : null}
      </View>
      {right}
    </MotionView>
  );
}
