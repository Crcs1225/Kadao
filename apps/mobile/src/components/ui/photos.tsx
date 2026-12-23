import { colors } from '@kadao/ui';
import { Image } from 'expo-image';
import { X, type LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { cn } from '@/lib/cn';

import { Card } from './controls';
import { RatingPill } from './data';
import { TONE, type Tone } from './menu';
import { Text } from './text';

/** A photo, or the service's color and icon when there is none or it does not load. */
export function Photo({ uri, Icon, tone, placeholder, width = '100%', height, radius = 0, label }: { uri: string | null; Icon: LucideIcon; tone: Tone; placeholder?: ReactNode; width?: number | '100%'; height: number; radius?: number; label?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <View className={cn('items-center justify-center overflow-hidden', TONE[tone].box)} style={{ width, height, borderRadius: radius }}>
      {uri && uri !== failed
        ? <Image source={{ uri }} accessibilityLabel={label} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} onError={() => setFailed(uri)} />
        : placeholder ?? <Icon size={Math.min(40, height * 0.35)} color={TONE[tone].icon} />}
    </View>
  );
}

type Place = { photo: string | null; /** Shown instead of the icon when there is no photo. */ placeholder?: ReactNode; Icon: LucideIcon; tone: Tone; title: string; subtitle?: string; rating?: number; badge?: ReactNode; onPress?: () => void };

/** A place in a sideways row (Home, Explore). */
export function PhotoCard({ photo, placeholder, Icon, tone, title, subtitle, rating, badge, onPress }: Place) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} className="w-[220px] overflow-hidden rounded-card-lg bg-white shadow-soft active:opacity-90">
      <Photo uri={photo} placeholder={placeholder} Icon={Icon} tone={tone} height={140} />
      {rating ? <View className="absolute right-3 top-3"><RatingPill value={rating} glass /></View> : null}
      <View className="gap-1 p-4">
        <Text weight="bold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{title}</Text>
        {subtitle ? <Text className="text-xs text-muted" numberOfLines={1}>{subtitle}</Text> : null}
        {badge ? <View className="mt-1 flex-row">{badge}</View> : null}
      </View>
    </Pressable>
  );
}

/** A place in a list: small photo beside its details. */
export function PlaceRow({ photo, placeholder, Icon, tone, title, subtitle, rating, badge, right, children, onPress }: Place & { right?: ReactNode; children?: ReactNode }) {
  return (
    <Card onPress={onPress} className="flex-row gap-4 p-3">
      <Photo uri={photo} placeholder={placeholder} Icon={Icon} tone={tone} width={88} height={88} radius={18} />
      <View className="flex-1 justify-center gap-1">
        <View className="flex-row items-start gap-2">
          <Text weight="bold" className="flex-1 text-base" numberOfLines={2}>{title}</Text>
          {rating ? <RatingPill value={rating} /> : null}
        </View>
        {subtitle ? <Text className="text-xs text-muted" numberOfLines={2}>{subtitle}</Text> : null}
        {children}
        {badge ? <View className="mt-1 flex-row flex-wrap items-center gap-1">{badge}</View> : null}
      </View>
      {right}
    </Card>
  );
}

/** A photo the person just chose, with a button to take it out again. */
export function PickedPhoto({ uri, size = 88, label, onRemove }: { uri: string; size?: number; label: string; onRemove: () => void }) {
  return (
    <View className="self-start pr-3 pt-3">
      <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 16 }} contentFit="cover" />
      <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onRemove} className="absolute right-0 top-0 h-8 w-8 items-center justify-center rounded-full bg-ink">
        <X size={16} color={colors.white} />
      </Pressable>
    </View>
  );
}
