import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, CheckCircle2, ImagePlus, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Button, Card, Chip, Header, Label, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

/** Report a driver (D-09): category, details and an optional photo. Serious reports suspend the driver until review. */
export default function ReportDriver() {
  const { bookingId } = useLocalSearchParams<{ bookingId: Id<'bookings'> }>();
  const booking = useQuery(api.bookings.get, { bookingId });
  const categories = useQuery(api.safety.reportCategories, {});
  const generateUploadUrl = useMutation(api.safety.generateUploadUrl);
  const createReport = useMutation(api.safety.createReport);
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
      let photoId: Id<'_storage'> | null = null;
      if (photo) {
        const uploadUrl = await generateUploadUrl({});
        const blob = await (await fetch(photo.uri)).blob();
        const res = await fetch(uploadUrl, { method: 'POST', headers: { 'Content-Type': photo.mimeType }, body: blob });
        if (!res.ok) throw new Error('The photo could not be uploaded. Try again or send without it.');
        photoId = ((await res.json()) as { storageId: Id<'_storage'> }).storageId;
      }
      setDone(await createReport({ bookingId, category: selected.id, text, photoId }));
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
          {error ? <Text className="text-sm text-danger">{error}</Text> : null}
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
              <Chip key={c.id} label={c.label} selected={c.id === category} onPress={() => setCategory(c.id)} />
            ))}
          </View>
          {selected?.serious ? (
            <View className="flex-row gap-2 rounded-2xl bg-danger-soft p-3">
              <AlertTriangle size={16} color={colors.danger} />
              <Text className="flex-1 text-xs text-danger">Serious report: the driver is suspended from new bookings at once, until the admin reviews it. If you are in danger now, use SOS.</Text>
            </View>
          ) : null}
        </View>
        <View className="gap-3">
          <Label>Details (optional)</Label>
          <TextInput
            multiline
            maxLength={1000}
            value={text}
            onChangeText={setText}
            placeholder="When and where, what the driver did…"
            placeholderTextColor={colors.faint}
            className="min-h-28 rounded-field bg-white p-4 font-sans text-base text-ink"
            textAlignVertical="top"
          />
        </View>
        <View className="gap-3">
          <Label>Photo (optional)</Label>
          {photo ? (
            <View className="self-start">
              <Image source={{ uri: photo.uri }} style={{ width: 120, height: 120, borderRadius: 16 }} contentFit="cover" />
              <Pressable accessibilityLabel="Remove photo" onPress={() => setPhoto(null)} className="absolute -right-2 -top-2 h-8 w-8 items-center justify-center rounded-full bg-ink">
                <X size={16} color={colors.white} />
              </Pressable>
            </View>
          ) : (
            <Button title="Add a photo" variant="outline" icon={<ImagePlus size={18} color={colors.ink} />} onPress={() => void pickPhoto()} />
          )}
          <Text className="text-xs text-faint">Only the Kadao admin sees the photo.</Text>
        </View>
      </View>
    </Screen>
  );
}
