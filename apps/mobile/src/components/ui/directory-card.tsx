import { Image } from 'expo-image';
import type { LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';

import { Box, Card, HStack, Icon, Pressable, VStack } from './gluestack';

export function DirectoryCard({ photo, FallbackIcon, placeholder, hint, onPress, children }: {
  photo: string | null;
  FallbackIcon: LucideIcon;
  /** Shown instead of the icon when there is no photo. */
  placeholder?: ReactNode;
  hint: string;
  onPress: () => void;
  children: ReactNode;
}) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const showPhoto = photo && photo !== failedPhoto;

  return (
    <Pressable accessibilityRole="button" accessibilityHint={hint}
      onPress={onPress} className="rounded-card data-[active=true]:opacity-80">
      <Card size="sm">
        <HStack className="items-start gap-3">
          <Box className="shrink-0 items-center justify-center overflow-hidden rounded-input bg-primary-soft"
            style={{ width: 72, height: 72 }}>
            {showPhoto ? (
              <Image source={photo} style={{ width: 72, height: 72 }} contentFit="cover"
                accessible={false} transition={150} onError={() => setFailedPhoto(photo)} />
            ) : placeholder ?? <Icon as={FallbackIcon} size="lg" className="text-primary" />}
          </Box>
          <VStack className="min-w-0 flex-1 gap-2">{children}</VStack>
        </HStack>
      </Card>
    </Pressable>
  );
}
