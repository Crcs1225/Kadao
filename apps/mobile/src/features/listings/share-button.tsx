import { api } from '@kadao/backend/api';
import { shareLink } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useConvexAuth, useMutation } from 'convex/react';
import { Share2 } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Pressable, Share } from 'react-native';

import { useT } from '@/lib/i18n';
import { WEB_ORIGIN } from '@/lib/web';

type Kind = 'resort' | 'restaurant' | 'guide';
const PATH: Record<Kind, string> = { resort: '/resorts', restaurant: '/restaurants', guide: '/guides' };

/**
 * Share a listing (G-01, decided 2026-12-14) through the phone's share sheet. The web link is tagged as a customer
 * share, with the signed-in customer's code, so Kadao counts the visits it brings.
 */
export function ShareButton({ kind, listingId, name }: { kind: Kind; listingId: string; name: string }) {
  const t = useT();
  const { isAuthenticated } = useConvexAuth();
  const myCode = useMutation(api.shares.myCode);
  const code = useRef<string | null>(null);
  useEffect(() => {
    if (isAuthenticated && !code.current) void myCode({}).then((c) => { code.current = c; }, () => undefined);
  }, [isAuthenticated, myCode]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Share {name}', { name })}
      hitSlop={8}
      onPress={async () => {
        if (isAuthenticated && !code.current) code.current = await myCode({}).catch(() => null);
        const url = shareLink(WEB_ORIGIN, `${PATH[kind]}/${listingId}`, 'share_sheet', code.current);
        await Share.share({ message: t('{name} on Kadao: {url}', { name, url }), url }).catch(() => undefined);
      }}
      className="h-10 w-10 items-center justify-center rounded-full bg-white shadow-soft active:opacity-80">
      <Share2 size={20} color={colors.ink} />
    </Pressable>
  );
}
