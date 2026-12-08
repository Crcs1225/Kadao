import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Heart } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Pressable } from 'react-native';

import { errorMessage } from '@/lib/format';

type Kind = 'stay' | 'restaurant' | 'dish' | 'tour' | 'guide';

/** Heart that saves a place to Favorites (Profile → Favorites). */
export function FavoriteButton({ kind, targetId, label }: { kind: Kind; targetId: string; label: string }) {
  const ids = useQuery(api.favorites.ids, { kind });
  const toggle = useMutation(api.favorites.toggle);
  const [busy, setBusy] = useState(false);
  const saved = ids?.includes(targetId) ?? false;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? `Remove ${label} from favorites` : `Save ${label} to favorites`}
      accessibilityState={{ selected: saved, disabled: busy || ids === undefined }}
      disabled={busy || ids === undefined}
      hitSlop={8}
      onPress={() => {
        setBusy(true);
        toggle({ kind, targetId, favorite: !saved })
          .catch((e: unknown) => Alert.alert('Could not save', errorMessage(e)))
          .finally(() => setBusy(false));
      }}
      className="h-10 w-10 items-center justify-center rounded-full bg-white shadow-soft active:opacity-80">
      <Heart size={20} color={saved ? colors.danger : colors.ink} fill={saved ? colors.danger : 'transparent'} />
    </Pressable>
  );
}
