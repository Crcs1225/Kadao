import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { BedDouble, CalendarDays, CheckCircle2, Hotel, Images, MessageCircle, Phone } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { TextInput, View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  DetailScreen,
  EmptyState,
  GlassPill,
  Header,
  Icon,
  InfoNote,
  Input,
  LoadingState,
  OptionRow,
  PhotoViewer,
  RatingPill,
  Screen,
  SectionCard,
  Stepper,
  Text,
} from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useTenant } from '@/lib/session';

import { TIER_BADGE } from './tier-badge';

/** YYYY-MM-DD for the tenant-local day `days` from today. */
function manilaDay(days: number) {
  return new Date(Date.now() + 8 * 3600 * 1000 + days * 86_400_000).toISOString().slice(0, 10);
}

/** Drafts 15 and 11 — resort detail and rooms (D-08). Verified: request a booking. Others: send an inquiry. */
export function ResortDetailScreen({ resortId }: { resortId: Id<'resorts'> }) {
  const { onDate } = useTenant();
  const resort = useQuery(api.resorts.get, { resortId, onDate });
  const request = useMutation(api.resorts.request);
  const inquire = useMutation(api.resorts.inquire);
  const [roomId, setRoomId] = useState<Id<'rooms'> | null>(null);
  const [startIn, setStartIn] = useState<0 | 1>(1);
  const [nights, setNights] = useState(1);
  const [message, setMessage] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactFacebook, setContactFacebook] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<'request' | 'inquiry' | null>(null);
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  if (resort === undefined) {
    return (
      <Screen header={<Header title="Stay" />}>
        <LoadingState label="Loading the stay…" />
      </Screen>
    );
  }
  if (resort === null) {
    return (
      <Screen header={<Header title="Stay" />}>
        <EmptyState Icon={Hotel} title="This stay is not listed" body="It may have been removed by the owner." />
      </Screen>
    );
  }
  const r = resort;
  const room = r.rooms.find((x) => x._id === roomId) ?? null;

  async function run(kind: 'request' | 'inquiry', fn: () => Promise<unknown>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await fn();
      setSent(kind);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const footer = sent ? (
    <Button title="See my stays" variant="secondary" onPress={() => router.replace('/tourist/resorts/stays')} />
  ) : r.canBookOnline ? (
    <View className="gap-2">
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button
        title={room ? `Request booking · ${pesoExact(room.nightlyRate * nights)}` : 'Choose a room'}
        disabled={!room}
        loading={pending}
        onPress={() =>
          void run('request', () =>
            request({
              resortId: r._id,
              roomId: room!._id,
              checkIn: manilaDay(startIn),
              checkOut: manilaDay(startIn + nights),
              ...(contactPhone.trim() ? { contactPhone: contactPhone.trim() } : {}),
              ...(contactFacebook.trim() ? { contactFacebook: contactFacebook.trim() } : {}),
            }),
          )
        }
      />
    </View>
  ) : !r.canInquire ? undefined : (
    <View className="gap-2">
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      <Button
        title="Send inquiry"
        disabled={!message.trim()}
        loading={pending}
        onPress={() => void run('inquiry', () => inquire({ resortId: r._id, message }))}
      />
    </View>
  );
  const gallery = r.photos.map((url) => ({ url, alt: r.name }));
  const notBookable =
    r.tier === 'pending'
      ? 'This stay’s business permit is still in process, so it cannot take online bookings yet.'
      : 'This stay has no business permit on file, so it cannot take online bookings.';

  return (
    <DetailScreen
      footer={footer}
      wrapHero={(hero) => <PhotoViewer images={gallery}>{hero}</PhotoViewer>}
      hero={{
        image: r.photos[0] ?? null,
        Icon: Hotel,
        gradient: 'ride',
        eyebrow: 'Stay',
        title: r.name,
        subtitle: r.description,
        right:
          gallery.length > 1 ? (
            <GlassPill>
              <Icon as={Images} size="xs" className="text-ink" />
              <Text weight="bold" className="text-xs">
                {gallery.length}
              </Text>
            </GlassPill>
          ) : undefined,
        chips: (
          <>
            <Badge label={TIER_BADGE[r.tier].label} tone={TIER_BADGE[r.tier].tone} />
            <RatingPill value={r.rating} count={r.ratingCount} />
          </>
        ),
      }}>
      <View className="gap-5 px-6 pt-3">
        {sent ? (
          <Card className="items-center gap-2">
            <View className="h-16 w-16 items-center justify-center rounded-full bg-success-soft">
              <Icon as={CheckCircle2} className="h-8 w-8 text-success" />
            </View>
            <Text weight="bold" className="text-lg">
              {sent === 'request' ? 'Request sent' : 'Inquiry sent'}
            </Text>
            <Text className="text-center text-sm text-muted">
              {sent === 'request'
                ? 'The stay will confirm or decline. Once confirmed, pay the deposit from My stays.'
                : 'The stay will reply to you. You can see it in My stays.'}
            </Text>
          </Card>
        ) : r.canBookOnline ? (
          <>
            <SectionCard Icon={BedDouble} title="Choose a room" index={1}>
              <View className="gap-2">
                {r.rooms.map((x) => (
                  <OptionRow
                    key={x._id}
                    title={x.name}
                    detail={`Up to ${x.capacity} guests · ${pesoExact(x.nightlyRate)} / night`}
                    selected={x._id === roomId}
                    onPress={() => setRoomId(x._id)}
                    leading={
                      x.photos[0] ? (
                        <PhotoViewer images={x.photos.map((url) => ({ url, alt: x.name }))}>
                          <Image source={{ uri: x.photos[0] }} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" />
                        </PhotoViewer>
                      ) : (
                        <View className="h-[52px] w-[52px] items-center justify-center rounded-input bg-white">
                          <Icon as={BedDouble} size="lg" className="text-primary" />
                        </View>
                      )
                    }
                  />
                ))}
              </View>
            </SectionCard>

            <SectionCard Icon={CalendarDays} title="Dates" tone="accent" index={2}>
              <View className="flex-row gap-2">
                <Chip label={`Today (${manilaDay(0).slice(5)})`} selected={startIn === 0} onPress={() => setStartIn(0)} />
                <Chip label={`Tomorrow (${manilaDay(1).slice(5)})`} selected={startIn === 1} onPress={() => setStartIn(1)} />
              </View>
              <View className="flex-row items-center justify-between">
                <View>
                  <Text weight="bold">Nights</Text>
                  <Text className="text-xs text-muted">
                    {manilaDay(startIn)} → {manilaDay(startIn + nights)}
                  </Text>
                </View>
                <Stepper value={nights} onChange={setNights} min={1} max={14} label="nights" />
              </View>
              <InfoNote>Pay the stay directly. Kadao only sends the request; the stay can add a pick-up ride for you.</InfoNote>
            </SectionCard>

            <SectionCard Icon={Phone} title="Contact for this booking" hint="Optional" tone="pink" index={3}>
              <Text className="text-xs text-muted">The stay can use these to reach you about your booking.</Text>
              <Input
                placeholder="Phone number"
                keyboardType="phone-pad"
                maxLength={40}
                value={contactPhone}
                onChangeText={setContactPhone}
                accessibilityLabel="Phone number (optional)"
              />
              <Input
                placeholder="https://facebook.com/..."
                autoCapitalize="none"
                keyboardType="url"
                maxLength={500}
                value={contactFacebook}
                onChangeText={setContactFacebook}
                accessibilityLabel="Facebook or Messenger link (optional)"
              />
            </SectionCard>
          </>
        ) : !r.canInquire ? (
          <InfoNote tone="warning">{`${notBookable} It has no account on Kadao either, so messages cannot reach it here. Contact the stay directly.`}</InfoNote>
        ) : (
          <SectionCard Icon={MessageCircle} title="Send an inquiry" index={1}>
            <InfoNote tone="warning">{notBookable}</InfoNote>
            <TextInput
              multiline
              maxLength={500}
              value={message}
              onChangeText={setMessage}
              placeholder="Dates, number of guests, questions…"
              placeholderTextColor={colors.faint}
              className="min-h-28 rounded-field bg-cream p-4 font-sans text-base text-ink"
              textAlignVertical="top"
            />
          </SectionCard>
        )}
      </View>
    </DetailScreen>
  );
}
