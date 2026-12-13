import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Camera } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Alert } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Avatar } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { PhotoTooBig, pickImage, usePhotoUpload } from '@/lib/photo-upload';

/** The person's own photo: tap to take one, choose one or remove it. Passengers see their driver's. */
export function ProfilePhoto({ name, size = 76 }: { name: string; size?: number }) {
  const t = useT();
  const details = useQuery(api.me.details, {});
  const setPhoto = useMutation(api.me.setPhoto);
  const upload = usePhotoUpload();
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      Alert.alert(t('Could not save the photo'), e instanceof PhotoTooBig ? t('Choose a photo under 5 MB.') : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const choose = (from: 'camera' | 'library') => run(async () => {
    const image = await pickImage(from, true);
    if (image) await setPhoto({ photoId: await upload(image, 'profile_photo') });
  });

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={details?.photoUrl ? t('Change your photo') : t('Add your photo')}
      disabled={busy}
      onPress={() => Alert.alert(t('Your photo'), undefined, [
        { text: t('Take a photo'), onPress: () => void choose('camera') },
        { text: t('Choose from the gallery'), onPress: () => void choose('library') },
        details?.photoUrl ? { text: t('Remove photo'), style: 'destructive', onPress: () => void run(() => setPhoto({ photoId: null })) } : { text: t('Cancel'), style: 'cancel' },
      ], { cancelable: true })}
      className="active:opacity-80">
      <Box className="rounded-full border-4 border-white bg-white"><Avatar name={name} photoUrl={details?.photoUrl} size={size} /></Box>
      <Box className="absolute bottom-0 right-0 h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-primary">
        {busy ? <ActivityIndicator size="small" color={colors.white} /> : <Camera size={15} color={colors.white} />}
      </Box>
    </Pressable>
  );
}
