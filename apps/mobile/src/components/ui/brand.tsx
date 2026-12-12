import { Image } from 'expo-image';
import { View } from 'react-native';

import { cn } from '@/lib/cn';

import { Text } from './text';

const MARK = require('../../../assets/images/kadao-waves-icon.png');

/** One-line product promise, shared by the welcome and sign-in screens. */
export const KADAO_TAGLINE = 'All-in-one local travel: rides, stays, food and guides.';

/**
 * Kadao logo: the lighthouse-and-wave app icon, optionally with the "Kadao" wordmark.
 * `tone="light"` puts a white wordmark on photos and dark backgrounds.
 */
export function KadaoLogo({ size = 48, wordmark = true, tone = 'dark', onImageReady }: {
  size?: number;
  wordmark?: boolean;
  tone?: 'dark' | 'light';
  onImageReady?: () => void;
}) {
  return (
    <View className="flex-row items-center gap-2.5" accessibilityRole="image" accessibilityLabel="Kadao">
      <Image
        source={MARK}
        onDisplay={onImageReady}
        onError={onImageReady}
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.26,
          borderWidth: tone === 'light' ? 2 : 0,
          borderColor: 'rgba(255,255,255,0.4)',
        }}
        contentFit="cover"
      />
      {wordmark ? (
        <Text weight="extrabold" className={cn('tracking-tighter', tone === 'light' ? 'text-white' : 'text-primary')} style={{ fontSize: size * 0.58 }}>
          Kadao
        </Text>
      ) : null}
    </View>
  );
}
