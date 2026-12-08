import { colors } from '@kadao/ui';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';

import { Text } from './text';

/** Cream page with safe-area top padding, scrolling body and an optional sticky footer. */
export function Screen({
  children,
  footer,
  header,
  scroll = true,
  className,
  onEndReached,
}: {
  children: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  className?: string;
  /** Lazy loading: called when the user scrolls near the end (load the next page of a list). */
  onEndReached?: () => void;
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
    <View className="flex-1 bg-cream" style={{ paddingTop: insets.top }}>
      {header}
      {scroll ? (
        <ScrollView className="flex-1" contentContainerClassName={cn('pb-8', className)} showsVerticalScrollIndicator={false} onScroll={onEndReached ? onScroll : undefined} scrollEventThrottle={onEndReached ? 200 : undefined}>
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
export function Header({ title, right, onBack }: { title: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View className="flex-row items-center justify-between px-6 pb-4 pt-4">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        className="h-11 w-11 items-center justify-center rounded-full border border-line bg-white active:opacity-70">
        <ChevronLeft size={22} color={colors.ink} />
      </Pressable>
      <Text weight="bold" className="mx-3 flex-1 text-center text-lg" numberOfLines={1}>
        {title}
      </Text>
      <View className="h-11 min-w-11 items-center justify-center">{right}</View>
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
        <Pressable onPress={onAction} hitSlop={8}>
          <Text weight="semibold" className="text-sm text-primary">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
