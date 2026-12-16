import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { useContext, useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { hasPhoneButtons } from '@/lib/nav-space';

import { Box } from './gluestack';

/**
 * Last row of a page without a footer: keeps its content above the phone's Back, Home and Recents buttons, which
 * Android draws over the app. Nothing on phones with gestures, above Kadao's own tabs, or while typing.
 */
export function PhoneButtonsSpace() {
  const { bottom } = useSafeAreaInsets();
  const aboveTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const [typing, setTyping] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (aboveTabs || typing || !hasPhoneButtons(bottom)) return null;
  return <Box className="bg-cream" style={{ height: bottom }} />;
}
