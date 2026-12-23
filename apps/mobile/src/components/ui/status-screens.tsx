import { colors } from '@kadao/ui';
import { useConvexConnectionState } from 'convex/react';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { CloudOff } from 'lucide-react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing } from 'react-native';
import { Box } from './gluestack';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useT } from '@/lib/i18n';

import { Button } from './controls';
import { Text } from './text';

/** After this long without data, a loading screen says so instead of spinning in silence. */
const SLOW_MS = 8_000;
/** A short drop (switching from Wi-Fi to data) shows nothing. */
const OFFLINE_MS = 4_000;

/** True once `on` has stayed true for `ms`. */
export function useAfter(on: boolean, ms: number) {
  const [after, setAfter] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setAfter(true), ms);
    return () => {
      clearTimeout(timer);
      setAfter(false);
    };
  }, [on, ms]);
  return on && after;
}

const mark = require('@/../assets/images/kadao-mark.png') as number;

/** The Kadao lighthouse, gently moving unless the phone asks for less motion. */
function Mark({ size }: { size: number }) {
  const [bob] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let stopped = false;
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      if (reduce || stopped) return;
      const step = (toValue: number) => Animated.timing(bob, { toValue, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true, isInteraction: false });
      loop = Animated.loop(Animated.sequence([step(1), step(0)]));
      loop.start();
    });
    return () => {
      stopped = true;
      loop?.stop();
    };
  }, [bob]);
  return (
    <Animated.View style={{ transform: [{ translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) }] }}>
      <Image source={mark} style={{ width: size, height: size }} contentFit="contain" accessibilityLabel="Kadao" />
    </Animated.View>
  );
}

/** Opening the app: looks like the splash screen, so the start is one picture until the first page is ready. */
export function LaunchScreen() {
  const t = useT();
  const slow = useAfter(true, SLOW_MS);
  return (
    <Box className="flex-1 items-center justify-center gap-6 px-8" style={{ backgroundColor: colors.primary }}>
      <Mark size={150} />
      <ActivityIndicator color={colors.white} accessibilityLabel={t('Loading…')} />
      <Text className="min-h-10 text-center text-sm text-white">{slow ? t('Still connecting. Check your mobile data or Wi-Fi.') : ''}</Text>
    </Box>
  );
}

/** The body of a page that waits for its data. Says so when it takes long. */
export function Loading({ label }: { label?: string }) {
  const t = useT();
  const slow = useAfter(true, SLOW_MS);
  return (
    <Box accessibilityRole="progressbar" accessibilityLabel={t('Loading…')} className="mt-16 items-center gap-3 px-8">
      <ActivityIndicator color={colors.primary} />
      {label || slow ? <Text className="text-center text-sm text-muted">{slow ? t('This is taking long. Check your mobile data or Wi-Fi.') : label}</Text> : null}
    </Box>
  );
}

/** A full page with the Kadao mark, what happened and what to do: errors, missing pages, blocked accounts. */
export function MessageScreen({ title, children, actions }: { title: string; children?: ReactNode; actions: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Box className="flex-1 items-center justify-center gap-3 bg-cream px-8" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <Box className="mb-3 h-20 w-20 items-center justify-center rounded-3xl bg-primary">
        <Image source={mark} style={{ width: 52, height: 52 }} contentFit="contain" accessibilityElementsHidden />
      </Box>
      <Text weight="extrabold" accessibilityRole="header" className="text-center text-2xl">{title}</Text>
      {children ? <Text className="text-center text-muted">{children}</Text> : null}
      <Box className="mt-5 gap-3 self-stretch">{actions}</Box>
    </Box>
  );
}

/** Any screen that fails shows this instead of closing the app. */
export function ErrorScreen({ message, onRetry, onHome }: { message: string; onRetry: () => void; onHome?: () => void }) {
  const t = useT();
  return (
    <MessageScreen title={t('Something went wrong')} actions={<>
      <Button title={t('Try again')} onPress={onRetry} />
      {onHome ? <Button title={t('Back to Home')} variant="outline" onPress={onHome} /> : null}
    </>}>
      {message}
    </MessageScreen>
  );
}

/**
 * Around every page. Without a connection it adds a bar on top: what is on screen may be old, and buttons will wait.
 * The bar takes its own row, so it never covers a title or a back button.
 */
export function OfflineFrame({ children }: { children: ReactNode }) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { isWebSocketConnected, hasEverConnected } = useConvexConnectionState();
  // Before the first connection the loading screen explains it.
  const offline = useAfter(hasEverConnected && !isWebSocketConnected, OFFLINE_MS);
  const said = useRef(false);
  const text = t('No connection. What you see may be old.');
  useEffect(() => {
    if (offline && !said.current) AccessibilityInfo.announceForAccessibility(text);
    said.current = offline;
  }, [offline, text]);
  // The pages stay in the same place of the tree, so they keep their state when the bar comes and goes.
  return (
    <Box className="flex-1 bg-cream">
      {offline ? (
        <Box className="flex-row items-center justify-center gap-2 bg-ink px-4 pb-2" style={{ paddingTop: insets.top + 6 }}>
          <StatusBar style="light" />
          <CloudOff size={14} color={colors.white} />
          <Text className="text-xs text-white">{text}</Text>
        </Box>
      ) : null}
      <SafeAreaInsetsContext.Provider value={offline ? { ...insets, top: 0 } : insets}>
        <Box key="pages" className="flex-1">{children}</Box>
      </SafeAreaInsetsContext.Provider>
    </Box>
  );
}
