import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useAction, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { FileText, Flag, ImagePlus, MessageSquareWarning, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { TextInput } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { FONT, Button, Chip, enterStep, GlassCard, Header, Icon, InfoNote, MotionView, Screen, SectionCard, SuccessHero, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

/** Report a driver (D-09): category, details and an optional photo. Serious reports are flagged for staff review. */
export function ReportScreen({ bookingId }: { bookingId: Id<'bookings'> }) {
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
        <Box className="px-6">
          <SuccessHero
            title="Report sent"
            body={
              done.suspended
                ? 'The driver is suspended from new bookings until the admin reviews your report.'
                : 'The admin will review it. Thank you for helping keep rides safe.'
            }
          />
        </Box>
      </Screen>
    );
  }

  return (
    <Screen
      header={<Header title="Report a problem" />}
      footer={
        <Box className="gap-2">
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <Button title="Send report" variant={selected?.serious ? 'danger' : 'primary'} disabled={!selected} loading={pending} onPress={() => void submit()} />
        </Box>
      }>
      <Box className="gap-5 px-6">
        {booking?.driver ? (
          <MotionView entering={enterStep(0)}>
            <GlassCard className="rounded-card-lg">
              <Box className="flex-row items-center gap-3 bg-danger-soft/50 p-4">
                <Box className="h-11 w-11 items-center justify-center rounded-input bg-white">
                  <Icon as={Flag} size="lg" className="text-danger" />
                </Box>
                <Text className="flex-1 text-sm">{`About your trip with ${booking.driver.name} (${booking.driver.plate}), trip code ${booking.tripCode}.`}</Text>
              </Box>
            </GlassCard>
          </MotionView>
        ) : null}
        <SectionCard Icon={MessageSquareWarning} title="What happened?" tone="danger" index={1}>
          <Box className="flex-row flex-wrap gap-2">
            {(categories ?? []).map((c) => (
              <Chip key={c.id} label={c.label} selected={c.id === category} onPress={() => setCategory(c.id)} />
            ))}
          </Box>
          {selected?.serious ? <InfoNote tone="error">Staff will review this serious report. If you are in danger now, use SOS.</InfoNote> : null}
        </SectionCard>
        <SectionCard Icon={FileText} title="Details" hint="Optional" index={2}>
          <TextInput
            multiline
            maxLength={1000}
            value={text}
            onChangeText={setText}
            placeholder="When and where, what the driver did…"
            placeholderTextColor={colors.faint}
            className="min-h-28 rounded-field border border-faint/30 bg-cream p-4 text-base text-ink"
            style={{ fontFamily: FONT.regular }}
            textAlignVertical="top"
          />
        </SectionCard>
        <SectionCard Icon={ImagePlus} title="Photo" hint="Optional" tone="accent" index={3}>
          {photo ? (
            <Box className="self-start">
              <Image source={{ uri: photo.uri }} style={{ width: 120, height: 120, borderRadius: 16 }} contentFit="cover" />
              <Pressable
                accessibilityLabel="Remove photo"
                onPress={() => setPhoto(null)}
                className="absolute -right-2 -top-2 h-8 w-8 items-center justify-center rounded-full bg-ink">
                <X size={16} color={colors.white} />
              </Pressable>
            </Box>
          ) : (
            <Button title="Add a photo" variant="outline" icon={<ImagePlus size={18} color={colors.ink} />} onPress={() => void pickPhoto()} />
          )}
          <Text className="text-xs text-faint">Only the Kadao admin sees the photo.</Text>
        </SectionCard>
      </Box>
    </Screen>
  );
}
