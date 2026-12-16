import { colors } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ChevronLeft, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import Animated, { interpolate, ReduceMotion, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { Button, Card, enterStep, GlassCard, KadaoLogo, MotionView, Text } from '@/components/ui';
import { Alert, AlertText, Box, Pressable } from '@/components/ui/gluestack';
import { KeyboardPage, PageFooter, type ScrollRef } from '@/components/ui/keyboard-page';

function BrandBloom({ color, side }: { color: string; side: 'left' | 'right' }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(1, { duration: 2100, reduceMotion: ReduceMotion.System });
  }, [progress]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [0, side === 'left' ? 24 : -22]) },
      { translateY: interpolate(progress.value, [0, 1], [0, 32]) },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', [side]: -90, top: -140 }, style]}>
      <Svg width={340} height={340}>
        <Defs>
          <RadialGradient id={'auth-bloom-' + side}>
            <Stop offset="0" stopColor={color} stopOpacity={0.48} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={340} height={340} fill={'url(#auth-bloom-' + side + ')'} />
      </Svg>
    </Animated.View>
  );
}

/**
 * Auth header (gluestack sign-in pattern): Kadao branding above the form title.
 */
function AuthHero({ eyebrow, title, subtitle, back }: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  back?: boolean;
}) {
  return (
    <Box>
      <MotionView entering={enterStep(0)} className="flex-row items-center gap-3 px-6 pb-5 pt-4">
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            className="data-[active=true]:scale-95">
            <GlassCard intensity={30} className="h-11 w-11 items-center justify-center rounded-full">
              <ChevronLeft size={22} color={colors.ink} />
            </GlassCard>
          </Pressable>
        ) : null}
        <KadaoLogo size={42} />
      </MotionView>
      <MotionView entering={enterStep(1)} className="px-6">
        {eyebrow ? <Text weight="bold" className="text-xs uppercase tracking-widest text-primary">
          {eyebrow}
        </Text> : null}
        <Text weight="extrabold" className="mt-1 text-[34px] leading-[41px] tracking-tight">
          {title}
        </Text>
        {subtitle ? <Text className="mt-2 text-base leading-6 text-muted">{subtitle}</Text> : null}
      </MotionView>
    </Box>
  );
}

/** Auth page with a safe-area scroll region and a soft brand backdrop. */
export function AuthLayout({
  eyebrow,
  title,
  subtitle,
  back,
  signIn,
  footer,
  children,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  back?: boolean;
  signIn?: boolean;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const scrollView = useRef<ScrollRef>(null);
  return (
    <Box className="flex-1 bg-cream">
      {signIn ? <StatusBar style="dark" /> : null}
      <Box pointerEvents="none" className="absolute left-0 right-0 top-0 h-[360px]">
        {signIn ? (
          <>
            <BrandBloom side="left" color={colors.primarySoft} />
            <BrandBloom side="right" color={colors.pink} />
          </>
        ) : <LinearGradient colors={[colors.primarySoft, colors.cream]} style={{ flex: 1 }} />}
      </Box>
      <KeyboardPage scroll={scrollView} className="flex-1 overflow-hidden" style={{ marginTop: insets.top }}>
        <ScrollView ref={scrollView} className="flex-1" contentContainerStyle={{ flexGrow: 1, paddingBottom: footer ? 16 : Math.max(insets.bottom, 24) }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <Box className="w-full max-w-[540px] flex-1 self-center">
            <AuthHero eyebrow={eyebrow} title={title} subtitle={subtitle} back={back} />
            <MotionView entering={enterStep(2)} className="flex-1 px-6 pt-6">
              {children}
            </MotionView>
          </Box>
        </ScrollView>
        {footer ? (
          <PageFooter className="border-t border-line bg-cream" min={20}>
            <Box className="w-full max-w-[540px] self-center px-6 pt-3">{footer}</Box>
          </PageFooter>
        ) : null}
      </KeyboardPage>
    </Box>
  );
}

/** Shakes its children sideways whenever `trigger` changes to a truthy value (a wrong entry). */
export function Shake({ trigger, children }: { trigger: unknown; children: ReactNode }) {
  const x = useSharedValue(0);
  useEffect(() => {
    if (!trigger) return;
    x.value = withSequence(
      withTiming(-9, { duration: 50 }),
      withTiming(9, { duration: 60 }),
      withTiming(-6, { duration: 60 }),
      withTiming(6, { duration: 60 }),
      withTiming(0, { duration: 50 }),
    );
  }, [trigger, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Round icon, title, message and an optional action: success, failure and "checking the link" states. */
export function AuthNotice({
  icon: Icon,
  tone = 'primary',
  title,
  message,
  action,
  loading,
}: {
  icon?: LucideIcon;
  tone?: 'primary' | 'success' | 'danger';
  title: string;
  message?: string;
  action?: { title: string; onPress: () => void };
  loading?: boolean;
}) {
  const color = tone === 'success' ? colors.success : tone === 'danger' ? colors.danger : colors.primary;
  const soft = tone === 'success' ? 'bg-success-soft' : tone === 'danger' ? 'bg-danger-soft' : 'bg-primary-soft';
  return (
    <Card className="items-center gap-3">
      <Box className={`h-16 w-16 items-center justify-center rounded-full ${soft}`}>
        {loading ? <ActivityIndicator color={color} /> : Icon ? <Icon size={30} color={color} /> : null}
      </Box>
      <Text weight="bold" className="text-center text-lg">
        {title}
      </Text>
      {message ? <Text className="text-center text-sm text-muted">{message}</Text> : null}
      {action ? <Button title={action.title} variant="outline" className="self-stretch" onPress={action.onPress} /> : null}
    </Card>
  );
}

/** Error box under a form. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Alert action="error" accessibilityLiveRegion="polite">
      <AlertText>{message}</AlertText>
    </Alert>
  );
}
