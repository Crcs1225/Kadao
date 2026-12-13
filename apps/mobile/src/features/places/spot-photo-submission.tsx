import { useSubmit } from '@kadao/ui/use-submit';
import { useAction, useMutation } from 'convex/react';
import * as ImagePicker from 'expo-image-picker';
import { Camera, ImagePlus } from 'lucide-react-native';
import { useState } from 'react';

import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';

import { Button, ConfirmDialog, ErrorText, InfoNote, PickedPhoto, SectionCard, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';

const MAX_BYTES = 900_000;

export function SpotPhotoSubmission({ bookingId, spot }: {
  bookingId: Id<'bookings'>;
  spot: { name: string; status: 'pending' | 'approved' | 'rejected' | null };
}) {
  const t = useT();
  const send = useAction(api.catalog.submitSpotPhoto);
  const remove = useMutation(api.catalog.removeSpotPhoto);
  const save = useSubmit(errorMessage);
  const [photo, setPhoto] = useState<{ uri: string; mime: string } | null>(null);
  const [confirm, setConfirm] = useState<'share' | 'remove' | null>(null);

  async function pick() {
    await save.run('pick', async () => {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.55, exif: false });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      if (asset.fileSize && asset.fileSize > MAX_BYTES) {
        save.setError(t('Choose a photo under 900 KB.'));
        return;
      }
      setPhoto({ uri: asset.uri, mime: asset.mimeType ?? 'image/jpeg' });
    });
  }

  async function finish() {
    const action = confirm;
    setConfirm(null);
    if (action === 'remove') {
      if (await save.run('remove', () => remove({ bookingId }))) setPhoto(null);
      return;
    }
    if (action !== 'share' || !photo) return;
    await save.run('share', async () => {
      const response = await fetch(photo.uri);
      if (!response.ok) throw new Error('Photo unavailable');
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength > MAX_BYTES) {
        save.setError(t('Choose a photo under 900 KB.'));
        return;
      }
      await send({ bookingId, bytes, mime: photo.mime });
      setPhoto(null);
    });
  }

  return (
    <SectionCard Icon={Camera} title={t('Share a place photo')}>
      {spot.status ? (
        <>
          <InfoNote>{t(spot.status === 'approved' ? 'Your photo is public on the place page.'
            : spot.status === 'pending' ? 'Your photo is waiting for moderation.' : 'This photo was not published.')}</InfoNote>
          <Button title={t('Remove photo')} variant="outline" loading={save.busy === 'remove'}
            disabled={save.pending} onPress={() => setConfirm('remove')} />
        </>
      ) : (
        <>
          <Text className="text-sm text-muted">
            {t('Share a photo you took at {place}. It appears publicly after approval. Avoid faces and private information.', { place: spot.name })}
          </Text>
          {photo ? <PickedPhoto uri={photo.uri} size={80} label={t('Remove photo')} onRemove={() => setPhoto(null)} /> : null}
          <Button title={t(photo ? 'Choose a different photo' : 'Choose photo')} variant="outline"
            icon={<ImagePlus size={18} />} loading={save.busy === 'pick'} disabled={save.pending} onPress={() => void pick()} />
          {photo ? <Button title={t('Submit photo')} loading={save.busy === 'share'} disabled={save.pending}
            onPress={() => setConfirm('share')} /> : null}
        </>
      )}
      <ErrorText>{save.error}</ErrorText>
      <ConfirmDialog open={confirm !== null} stackActions title={t(confirm === 'remove' ? 'Remove this photo?' : 'Share this photo publicly?')}
        message={t(confirm === 'remove' ? 'This removes the photo from the place page and moderation queue.'
          : 'Once approved, anyone viewing the place page can see this photo.')}
        confirmLabel={t(confirm === 'remove' ? 'Remove photo' : 'Submit photo')} onClose={() => setConfirm(null)} onConfirm={() => void finish()} />
    </SectionCard>
  );
}
