import { History, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { FadeOut, LinearTransition, ZoomIn } from 'react-native-reanimated';

import { MotionView, Text } from '@/components/ui';
import { Box, Icon, Pressable } from '@/components/ui/gluestack';
import { useT } from '@/lib/i18n';

// Recent searches for this session (not saved): the last five that led somewhere.
let recent: string[] = [];
const listeners = new Set<(r: string[]) => void>();
const set = (next: string[]) => { recent = next; listeners.forEach((l) => l(recent)); };

export function rememberSearch(q: string) {
  const text = q.trim();
  if (text.length < 2) return;
  set([text, ...recent.filter((r) => r.toLowerCase() !== text.toLowerCase())].slice(0, 5));
}

export function RecentSearches({ onPick }: { onPick: (q: string) => void }) {
  const t = useT();
  const [items, setItems] = useState(recent);
  useEffect(() => {
    listeners.add(setItems);
    return () => { listeners.delete(setItems); };
  }, []);
  if (!items.length) return null;
  return (
    <Box className="flex-row flex-wrap items-center gap-2 px-6 pb-4">
      <Icon as={History} size="xs" className="text-faint" />
      {items.map((r) => (
        <MotionView key={r} entering={ZoomIn.springify().damping(16)} exiting={FadeOut.duration(150)} layout={LinearTransition}
          className="flex-row items-center rounded-full border border-line bg-white">
          <Pressable accessibilityRole="button" onPress={() => onPick(r)} className="min-h-10 justify-center pl-4 data-[active=true]:opacity-60">
            <Text weight="semibold" className="text-xs text-muted">{r}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Remove {item}', { item: r })} onPress={() => set(recent.filter((x) => x !== r))}
            className="min-h-10 w-9 items-center justify-center">
            <Icon as={X} size="2xs" className="text-faint" />
          </Pressable>
        </MotionView>
      ))}
    </Box>
  );
}
