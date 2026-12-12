import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useConvexAuth, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { StatusBar } from 'expo-status-bar';
import { ArrowRight, Car, Compass } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, useColorScheme, useWindowDimensions, View } from 'react-native';
import Animated, { interpolate, useAnimatedProps, useAnimatedReaction, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';
import { scheduleOnRN } from 'react-native-worklets';

import { Button, Icon, KadaoLogo, Text } from '@/components/ui';
import { cn } from '@/lib/cn';

const SEEN_KEY = 'kadao.welcome.v1.seen';
const SLIDES = [
  {
    title: 'A ride to the coast',
    body: 'Book a local driver, see your fare upfront, and pay in cash at the end of the ride.',
    label: 'Local rides',
    image: require('../../../assets/images/bolinao-coast.webp'),
    tint: colors.primarySoft,
  },
  {
    title: 'Stay a little longer',
    body: 'Find a cottage, pre-order a meal, or book a space for your group with a local business.',
    label: 'Stays and food',
    image: require('../../../../web/public/stay-demo/patar-cottage.webp'),
    tint: colors.pink,
  },
  {
    title: 'Explore with a local',
    body: 'Book a certified guide. If you need help on a trip, Kadao can share your location with your emergency contact.',
    label: 'Guides and trip safety',
    image: require('../../../../web/public/tour-stops/lighthouse.webp'),
    tint: colors.accent,
  },
] as const;

type Slide = (typeof SLIDES)[number];
type Swipe = { offset: SharedValue<number>; width: number; index: number };

async function readSeen() {
  if (Platform.OS === 'web') return typeof window !== 'undefined' && window.localStorage.getItem(SEEN_KEY) === '1';
  return (await SecureStore.getItemAsync(SEEN_KEY)) === '1';
}

async function rememberSeen() {
  if (Platform.OS === 'web') {
    window.localStorage.setItem(SEEN_KEY, '1');
  } else {
    await SecureStore.setItemAsync(SEEN_KEY, '1');
  }
}

function Backdrop({ offset, width, index, tint, dark }: Swipe & { tint: string; dark: boolean }) {
  const fade = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - Math.abs(offset.value / width - index)),
  }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, fade]}>
      <LinearGradient colors={dark ? [colors.ink, tint + '18'] : [tint, colors.cream]} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

function SlidePage({ slide, offset, width, index, photoHeight, active, reduceMotion, dark }: Swipe & {
  slide: Slide;
  photoHeight: number;
  active: boolean;
  reduceMotion: boolean;
  dark: boolean;
}) {
  const photo = useAnimatedStyle(() => ({
    transform: [{ translateX: reduceMotion ? 0 : interpolate(offset.value / width - index, [-1, 1], [-24, 24], 'clamp') }],
  }));
  const label = useAnimatedStyle(() => ({
    transform: [{ translateX: reduceMotion ? 0 : interpolate(offset.value / width - index, [-1, 1], [-45, 45], 'clamp') }],
  }));
  const copy = useAnimatedStyle(() => {
    const distance = offset.value / width - index;
    return {
      opacity: reduceMotion ? 1 : interpolate(Math.abs(distance), [0, 0.8], [1, 0.25], 'clamp'),
      transform: [{ translateY: reduceMotion ? 0 : interpolate(Math.abs(distance), [0, 1], [0, 16], 'clamp') }],
    };
  });

  return (
    <ScrollView
      style={{ width }}
      contentContainerStyle={{ paddingHorizontal: width < 360 ? 18 : 24, paddingBottom: 20 }}
      showsVerticalScrollIndicator={false}
      importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
      accessibilityElementsHidden={!active}>
      <View className="justify-end overflow-hidden rounded-card-lg bg-primary-soft" style={{ height: photoHeight }}>
        <Animated.View style={[StyleSheet.absoluteFill, { left: -24, right: -24 }, photo]}>
          <Image source={slide.image} style={StyleSheet.absoluteFill} contentFit="cover" />
        </Animated.View>
        <LinearGradient colors={['transparent', 'rgba(13,32,63,0.72)']} style={StyleSheet.absoluteFill} />
        <Animated.View style={label}>
          <View className="m-4 flex-row items-center gap-2 self-start rounded-full bg-white px-3 py-2">
            <SlideGlyph offset={offset} width={width} index={index} reduceMotion={reduceMotion} />
            <Text weight="bold" className="text-xs">{slide.label}</Text>
          </View>
        </Animated.View>
      </View>
      <Animated.View style={copy}>
        <Text accessibilityRole="header" weight="extrabold" className={cn('mt-5 text-[34px] leading-[41px] tracking-tight', dark && 'text-white')}>
          {slide.title}
        </Text>
        <Text className={cn('mt-2 text-base leading-6 text-muted', dark && 'text-white/80')}>{slide.body}</Text>
      </Animated.View>
    </ScrollView>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const RING_LENGTH = 2 * Math.PI * 10;

function SlideGlyph({ offset, width, index, reduceMotion }: Swipe & { reduceMotion: boolean }) {
  const ring = useAnimatedProps(() => ({
    strokeDashoffset: RING_LENGTH * (reduceMotion ? 0 : Math.min(1, Math.abs(offset.value / width - index))),
  }));
  const bars = useAnimatedStyle(() => ({
    transformOrigin: 'center bottom',
    transform: [{ scaleY: reduceMotion ? 1 : Math.max(0.1, 1 - Math.abs(offset.value / width - index)) }],
  }));

  return (
    <View pointerEvents="none" className="h-6 w-6 items-center justify-center">
      {index === 0 ? (
        <Icon as={Car} size="sm" className="text-primary" />
      ) : index === 1 ? (
        <Animated.View style={bars}>
          <View className="h-4 flex-row items-end gap-0.5">
            <View className="h-1.5 w-1 rounded-full bg-primary/50" />
            <View className="h-2.5 w-1 rounded-full bg-primary/75" />
            <View className="h-4 w-1 rounded-full bg-primary" />
          </View>
        </Animated.View>
      ) : (
        <>
          <Compass size={12} color={colors.primary} />
          <Svg width={24} height={24} style={StyleSheet.absoluteFill}>
            <Circle cx={12} cy={12} r={10} fill="none" stroke={colors.primarySoft} strokeWidth={1.5} />
            <AnimatedCircle cx={12} cy={12} r={10} fill="none" stroke={colors.primary} strokeWidth={1.5}
              strokeDasharray={[RING_LENGTH, RING_LENGTH]} animatedProps={ring} />
          </Svg>
        </>
      )}
    </View>
  );
}

function PageDot({ offset, width, index, active, title, onPress, dark, reduceMotion }: Swipe & {
  active: boolean;
  title: string;
  onPress: () => void;
  dark: boolean;
  reduceMotion: boolean;
}) {
  const pill = useAnimatedStyle(() => ({
    width: reduceMotion ? (active ? 28 : 8) : interpolate(Math.abs(offset.value / width - index), [0, 1], [28, 8], 'clamp'),
    opacity: reduceMotion ? (active ? 1 : 0.4) : interpolate(Math.abs(offset.value / width - index), [0, 1], [1, 0.4], 'clamp'),
  }));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ selected: active }}
      onPress={onPress} className="h-11 w-11 items-center justify-center">
      <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: dark ? colors.white : colors.primary }, pill]} />
    </Pressable>
  );
}

export function WelcomeScreen() {
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  const previewing = __DEV__ && preview === '1';
  const insets = useSafeAreaInsets();
  const windowSize = useWindowDimensions();
  const dark = useColorScheme() === 'dark';
  const reduceMotion = useReducedMotion();
  const width = Math.min(windowSize.width, 540);
  const photoHeight = Math.max(150, Math.min(380, windowSize.height * 0.38, width * 0.96));
  const { isAuthenticated, isLoading } = useConvexAuth();
  const signInOptions = useQuery(api.me.signInOptions, {});
  const scroller = useAnimatedRef<Animated.ScrollView>();
  const offset = useSharedValue(0);
  const [page, setPage] = useState(0);
  const [seen, setSeen] = useState<boolean | null>(null);
  const finishing = useRef(false);
  const pageRef = useRef(0);
  const lastIndex = SLIDES.length - 1;

  useEffect(() => {
    let mounted = true;
    void readSeen().then((value) => { if (mounted) setSeen(value); }).catch(() => { if (mounted) setSeen(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    scroller.current?.scrollTo({ x: pageRef.current * width, animated: false });
  }, [scroller, width]);

  const onScroll = useAnimatedScrollHandler((event) => { offset.value = event.contentOffset.x; });
  const updatePage = (index: number) => {
    pageRef.current = index;
    setPage(index);
  };
  useAnimatedReaction(
    () => Math.max(0, Math.min(lastIndex, Math.round(offset.value / width))),
    (index, previous) => { if (index !== previous) scheduleOnRN(updatePage, index); },
  );
  const primary = useAnimatedStyle(() => ({
    width: reduceMotion ? '100%' : interpolate(offset.value / width, [lastIndex - 1, lastIndex], [Math.min(250, width - 48), width - 48], 'clamp'),
  }));

  if (!previewing) {
    if (isAuthenticated) return <Redirect href="/" />;
    if (isLoading || seen === null) return <View className="flex-1 bg-cream" />;
    if (seen) return <Redirect href="/sign-in" />;
  }

  const last = page === lastIndex;
  const goTo = (index: number) => {
    scroller.current?.scrollTo({ x: index * width, animated: !reduceMotion });
  };
  async function finish(mode: 'signIn' | 'signUp') {
    if (previewing) {
      router.replace('/');
      return;
    }
    if (finishing.current) return;
    finishing.current = true;
    await rememberSeen().catch(() => undefined);
    router.replace(mode === 'signUp' ? '/sign-up' : '/sign-in');
  }

  return (
    <View className={cn('flex-1 items-center', dark ? 'bg-ink' : 'bg-cream')} style={{ paddingTop: insets.top }}>
      <StatusBar style={dark ? 'light' : 'dark'} />
      {SLIDES.map((slide, index) => <Backdrop key={slide.title} offset={offset} width={width} index={index} tint={slide.tint} dark={dark} />)}
      <View style={{ width, flex: 1 }}>
        <View className="flex-row items-center justify-between px-6 pb-4 pt-3">
          <KadaoLogo size={38} />
          {!last ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Skip introduction" onPress={() => goTo(lastIndex)} className="min-h-11 justify-center rounded-full border border-line bg-white px-4">
              <Text weight="bold" className="text-sm">Skip</Text>
            </Pressable>
          ) : <View className="h-11" />}
        </View>
        <Animated.ScrollView ref={scroller} horizontal pagingEnabled showsHorizontalScrollIndicator={false} scrollEventThrottle={16}
          onScroll={onScroll} style={{ flex: 1 }}>
          {SLIDES.map((slide, index) => (
            <SlidePage key={slide.title} slide={slide} offset={offset} width={width} index={index} photoHeight={photoHeight}
              active={index === page} reduceMotion={reduceMotion} dark={dark} />
          ))}
        </Animated.ScrollView>
        <View className="items-center gap-3 px-6 pt-2" style={{ paddingBottom: Math.max(insets.bottom, Platform.OS === 'android' ? 26 : 12) }}>
          <View accessibilityRole="tablist" className="flex-row items-center justify-center">
            {SLIDES.map((slide, index) => (
              <PageDot key={slide.title} offset={offset} width={width} index={index} active={index === page} title={slide.title}
                onPress={() => goTo(index)} dark={dark} reduceMotion={reduceMotion} />
            ))}
          </View>
          <Animated.View style={primary}>
            <Button title={last ? 'Get started' : 'Next'} icon={<ArrowRight size={18} color={colors.white} />}
              onPress={last ? () => void finish(signInOptions?.email === false ? 'signIn' : 'signUp') : () => goTo(page + 1)} />
          </Animated.View>
          <Pressable accessibilityRole="button" onPress={() => void finish('signIn')} className="min-h-11 items-center justify-center">
            <Text weight="semibold" className={cn('text-sm text-muted', dark && 'text-white/80')}>
              Already have an account? <Text weight="bold" className={dark ? 'text-white' : 'text-primary'}>Sign in</Text>
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
