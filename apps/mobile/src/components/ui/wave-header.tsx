import { colors, diagonal, gradients } from '@kadao/ui';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, type ReactNode } from 'react';
import { View } from 'react-native';

import { manilaHour } from '@/lib/time';

import { Bangka, Bobbing, Waves } from './illustrations';

/** The sky by the time of day in Bolinao. Its first color also goes behind the status bar (Screen topColor). */
export function sky(now = Date.now()) {
  const h = manilaHour(now);
  return h >= 5 && h < 18 ? gradients.day : gradients.night;
}

/** Sky, sun and sea with a bangka: the top of Home, sign-in and Account. White text goes on it. */
export function WaveHeader({ children, boat = true }: { children: ReactNode; boat?: boolean }) {
  // White clock and battery while this page is open.
  useFocusEffect(useCallback(() => {
    setStatusBarStyle('light');
    return () => setStatusBarStyle('dark');
  }, []));
  return (
    <LinearGradient colors={[...sky()]} start={diagonal.start} end={diagonal.end}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: 34, bottom: 26, width: 92, height: 92, borderRadius: 46, backgroundColor: 'rgba(250,204,21,0.28)', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: colors.star }} />
      </View>
      <View className="px-6 pt-4">{children}</View>
      <View className="mt-4 h-20 justify-end" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {boat ? <Bobbing style={{ position: 'absolute', left: 36, bottom: 20 }}><Bangka size={62} /></Bobbing> : null}
        <Waves />
      </View>
    </LinearGradient>
  );
}
