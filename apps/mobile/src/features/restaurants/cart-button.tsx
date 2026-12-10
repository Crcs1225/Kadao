import { router } from 'expo-router';
import { ShoppingBag } from 'lucide-react-native';

import { RoundButton } from '@/components/ui';
import { useT } from '@/lib/i18n';

import { useCart } from './cart';

/** The food cart in a page header, with the number of dishes. */
export function CartButton({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const t = useT();
  const { count } = useCart();
  if (hideWhenEmpty && count === 0) return null;
  return <RoundButton Icon={ShoppingBag} label={t('Cart')} count={count} onPress={() => router.push('/tourist/cart')} />;
}
