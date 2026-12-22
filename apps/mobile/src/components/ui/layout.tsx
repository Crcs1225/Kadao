import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { ScrollView, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn } from '@/lib/cn';
import { useT } from '@/lib/i18n';

import { Box, HStack, Icon, Pressable, VStack } from './gluestack';
import { KeyboardPage, PageFooter, type ScrollRef } from './keyboard-page';
import { enterStep, MotionView } from './motion';
import { PhoneButtonsSpace } from './phone-buttons';
import { Text } from './text';

/** Cream page with safe-area top padding, scrolling body and an optional sticky footer. */
export function Screen({
  children,
  footer,
  header,
  scroll = true,
  className,
  onEndReached,
  topColor,
  bleed,
}: {
  children: ReactNode;
  footer?: ReactNode;
  header?: ReactNode;
  scroll?: boolean;
  className?: string;
  /** Lazy loading: called when the user scrolls near the end (load the next page of a list). */
  onEndReached?: () => void;
  /** Color behind the phone's status bar, for a page that starts with a colored header. */
  topColor?: string;
  /** Content starts under the status bar (detail pages with a photo header). */
  bleed?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const scrollView = useRef<ScrollRef>(null);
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
    <KeyboardPage scroll={scrollView} className="flex-1 bg-cream" style={{ paddingTop: bleed ? 0 : insets.top }}>
      {topColor && !bleed ? <Box style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top, backgroundColor: topColor }} /> : null}
      {header}
      {scroll ? (
        <ScrollView
          ref={scrollView}
          className="flex-1"
          contentContainerClassName={cn('pb-8', className)}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onScroll={onEndReached ? onScroll : undefined}
          scrollEventThrottle={onEndReached ? 200 : undefined}>
          {children}
        </ScrollView>
      ) : (
        <Box className={cn('flex-1', className)}>{children}</Box>
      )}
      {footer ? (
        <PageFooter>{footer}</PageFooter>
      ) : <PhoneButtonsSpace />}
    </KeyboardPage>
  );
}

/** Secondary screen header with room for a long title and an optional action. */
export function Header({ title, subtitle, right, onBack, back = true }: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onBack?: () => void;
  back?: boolean;
}) {
  const t = useT();
  return (
    <HStack className="min-h-16 items-center gap-3 px-6 pb-3 pt-2">
      {back ? <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Back')}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        className="h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-white shadow-soft data-[active=true]:scale-95">
        <Icon as={ChevronLeft} size="xl" className="text-on-accent" />
      </Pressable> : null}
      <VStack className="min-w-0 flex-1 gap-0.5">
        <Text weight="extrabold" accessibilityRole="header" className="text-xl leading-6">{title}</Text>
        {subtitle ? <Text className="text-sm text-muted">{subtitle}</Text> : null}
      </VStack>
      {right ? <Box className="max-w-[44%] shrink-0 items-end justify-center">{right}</Box> : null}
    </HStack>
  );
}

/** Title of a page in the bottom menu: no back button. */
export function TabHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <Box className="min-h-16 flex-row items-center justify-between gap-3 px-6 pb-2 pt-4">
      <Text weight="extrabold" accessibilityRole="header" className="flex-1 text-2xl tracking-tight">{title}</Text>
      {right}
    </Box>
  );
}

export function SectionHeader({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <Box className="mb-4 flex-row items-center justify-between gap-3 px-6">
      <Text weight="bold" accessibilityRole="header" className="min-w-0 flex-1 text-lg">
        {title}
      </Text>
      {action ? (
        <Pressable onPress={onAction} hitSlop={8} accessibilityRole="button">
          <Text weight="semibold" className="text-sm text-primary">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </Box>
  );
}

/** Big title for a tab screen, with an optional line under it and an action on the right. */
export function PageTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <MotionView entering={enterStep(0)} className="flex-row items-end justify-between gap-3 px-6 pt-6">
      <Box className="min-w-0 flex-1">
        <Text weight="extrabold" className="text-[28px] leading-9 tracking-tight">
          {title}
        </Text>
        {subtitle ? <Text className="mt-1 text-sm text-muted">{subtitle}</Text> : null}
      </Box>
      {right}
    </MotionView>
  );
}
