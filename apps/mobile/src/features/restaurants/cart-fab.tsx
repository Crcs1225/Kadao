import { BottomTabBarHeightContext } from 'expo-router/js-tabs';
import { router } from 'expo-router';
import { ShoppingBag } from 'lucide-react-native';
import { useContext } from 'react';
import { ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MotionView, Text } from '@/components/ui';
import { Box, Icon, Pressable } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';
import { navSpace } from '@/lib/nav-space';

import { useCart } from './cart';

/** The food cart, floating over the page while it has dishes. Put it last in a `flex-1` box around the page. */
export function CartFab() {
  const t = useT();
  const { count } = useCart();
  const { bottom } = useSafeAreaInsets();
  const aboveTabs = useContext(BottomTabBarHeightContext) !== undefined;
  if (count === 0) return null;
  return (
    <Box pointerEvents="box-none" className="absolute right-6" style={{ bottom: 16 + (aboveTabs ? 0 : navSpace(bottom)) }}>
      <MotionView entering={ZoomIn.springify().damping(14)}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${t('Cart')}, ${count}`} onPress={() => router.push('/tourist/cart')}
          className="h-14 w-14 items-center justify-center rounded-full bg-primary shadow-cta data-[active=true]:opacity-80">
          <Icon as={ShoppingBag} size="lg" className="text-white" />
        </Pressable>
        <Box pointerEvents="none" className="absolute -right-1 -top-1 min-w-6 items-center rounded-full border-2 border-white bg-ink px-1">
          <Text weight="bold" className="text-[11px] leading-5 text-white">{count > 99 ? '99+' : count}</Text>
        </Box>
      </MotionView>
    </Box>
  );
}
