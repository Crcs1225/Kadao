import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useAction, useQuery } from 'convex/react';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { AlertTriangle, CheckCircle2, ImagePlus } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, ErrorText, Header, Input, Label, PickedPhoto, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** Report a driver (D-09): category, details and an optional photo. Serious reports are flagged for staff review. */
export function ReportScreen({ bookingId }: { bookingId: Id<'bookings'> }) {
  const t = useT();
  const booking = useQuery(api.bookings.get, { bookingId });
  const categories = useQuery(api.safety.reportCategories, {});
  const submitReport = useAction(api.safety.submitReport);
  const [category, setCategory] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; mimeType: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ suspended: boolean } | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  const selected = categories?.find((c) => c.id === category);

  async function pickPhoto() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
    if (!result.canceled && result.assets[0]) setPhoto({ uri: result.assets[0].uri, mimeType: result.assets[0].mimeType ?? 'image/jpeg' });
  }

  async function submit() {
    if (inFlight.current || !selected) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const attachment = photo ? { bytes: await (await fetch(photo.uri)).arrayBuffer(), mime: photo.mimeType } : undefined;
      if (attachment && attachment.bytes.byteLength > 900_000) throw new Error('Choose a photo smaller than 900 KB.');
      setDone(await submitReport({ bookingId, category: selected.id, text, photo: attachment }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  if (done) {
    return (
      <Screen header={<Header title="Report" />} footer={<Button title="Back to trip" onPress={() => router.back()} />}>
        <View className="px-6">
          <Card className="items-center gap-2">
            <CheckCircle2 size={36} color={colors.success} />
            <Text weight="bold" className="text-lg">
              Report sent
            </Text>
            <Text className="text-center text-sm text-muted">
              {done.suspended ? 'The driver is suspended from new bookings until the admin reviews your report.' : 'The admin will review it. Thank you for helping keep rides safe.'}
            </Text>
          </Card>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title="Report a problem" />}
      footer={
        <View className="gap-2">
          <ErrorText>{error}</ErrorText>
          <Button title="Send report" variant={selected?.serious ? 'danger' : 'primary'} disabled={!selected} loading={pending} onPress={() => void submit()} />
        </View>
      }>
      <View className="gap-5 px-6">
        {booking?.driver ? (
          <Text className="text-sm text-muted">
            About your trip with {booking.driver.name} ({booking.driver.plate}), trip code {booking.tripCode}.
          </Text>
        ) : null}
        <View className="gap-3">
          <Label>What happened?</Label>
          <View className="flex-row flex-wrap gap-2">
            {(categories ?? []).map((c) => (
              <Chip key={c.id} label={t(c.label)} selected={c.id === category} onPress={() => setCategory(c.id)} />
            ))}
          </View>
          {selected?.serious ? (
            <View className="flex-row gap-2 rounded-2xl bg-danger-soft p-3">
              <AlertTriangle size={16} color={colors.danger} />
              <Text className="flex-1 text-xs text-danger">Staff will review this serious report. If you are in danger now, use SOS.</Text>
            </View>
          ) : null}
        </View>
        <View className="gap-3">
          <Label>Details (optional)</Label>
          <Input multiline maxLength={1000} value={text} onChangeText={setText} placeholder="When and where, what the driver did…" accessibilityLabel="Details" />
        </View>
        <View className="gap-3">
          <Label>Photo (optional)</Label>
          {photo ? (
            <PickedPhoto uri={photo.uri} size={120} label="Remove photo" onRemove={() => setPhoto(null)} />
          ) : (
            <Button title="Add a photo" variant="outline" icon={<ImagePlus size={18} color={colors.ink} />} onPress={() => void pickPhoto()} />
          )}
          <Text className="text-xs text-faint">Only the Kadao admin sees the photo.</Text>
        </View>
      </View>
    </Screen>
  );
}
