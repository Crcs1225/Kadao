import { X } from 'lucide-react-native';
import { colors } from '@kadao/ui';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button, Card, Photo, RatingPill, Text, TONE, type Tone } from '@/components/ui';
import { Box, Pressable } from '@/components/ui/gluestack';
import { LiveMap } from '@/features/maps/live-map';
import type { MapPin } from '@/features/maps/map-pin';
import { useT } from '@/lib/i18n';

import type { Item } from './explore-screen';

/** Something from Explore's results that has a pin. `rideTo` is its ride place id. */
export type MapItem = Item & { pin: { lat: number; lng: number; rideTo: string }; symbol: NonNullable<MapPin['symbol']>; tone: Tone };

/** Explore's results on a map. Tapping a pin opens a small card; nothing is guessed, so only pinned places show. */
export function ExploreMap({ items, loading, canRide, onOpen }: { items: MapItem[]; loading: boolean; canRide: boolean; onOpen: (item: MapItem) => void }) {
  const t = useT();
  const [height, setHeight] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const item = items.find((i) => i.key === selected);
  const pins = items.map((i): MapPin => ({ id: i.key, title: i.title, color: TONE[i.tone].icon, symbol: i.symbol, lat: i.pin.lat, lng: i.pin.lng }));

  return (
    <Box className="flex-1" onLayout={(e) => setHeight(Math.round(e.nativeEvent.layout.height))}>
      {height ? <LiveMap pins={pins} height={height} fill selectedId={item?.key ?? null} onPinPress={setSelected} /> : null}
      {!items.length && !loading ? (
        <Box className="absolute left-6 right-6 top-4" pointerEvents="none">
          <Card className="p-4"><Text weight="bold" className="text-center text-sm">{t('Nothing here has a map pin yet.')}</Text></Card>
        </Box>
      ) : null}
      {item ? (
        <Box className="absolute bottom-6 left-4 right-4">
          <Card className="gap-3 p-3">
            <Box className="flex-row gap-3">
              <Photo uri={item.photo} Icon={item.Icon} tone={item.tone} width={72} height={72} radius={16} />
              <Box className="flex-1 justify-center gap-1">
                <Text weight="bold" className="text-base" numberOfLines={2}>{item.title}</Text>
                <Text className="text-xs text-muted" numberOfLines={2}>{item.subtitle}</Text>
                {item.rating ? <Box className="flex-row"><RatingPill value={item.rating} /></Box> : null}
              </Box>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Close')} onPress={() => setSelected(null)} className="h-11 w-11 items-center justify-center rounded-full active:bg-cream">
                <X size={20} color={colors.muted} />
              </Pressable>
            </Box>
            <Box className="flex-row gap-3">
              <Box className="flex-1"><Button title={t('Details')} variant={canRide ? 'outline' : 'primary'} onPress={() => onOpen(item)} /></Box>
              {canRide ? (
                <Box className="flex-1">
                  <Button title={t('Ride here')} onPress={() => router.push({ pathname: '/tourist/book-ride', params: { to: item.pin.rideTo } })} />
                </Box>
              ) : null}
            </Box>
          </Card>
        </Box>
      ) : null}
    </Box>
  );
}
