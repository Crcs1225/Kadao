import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { BedDouble, CheckCircle2, Minus, Plus, Users } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { Badge, Button, Card, Chip, Header, Label, RatingPill, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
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
      <Screen header={<Header title="Resort" />}>
        <ActivityIndicator className="mt-16" color={colors.primary} />
      </Screen>
    );
  }
  if (resort === null) {
    return (
      <Screen header={<Header title="Resort" />}>
        <Text className="px-6 text-muted">This resort is not listed.</Text>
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
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button
        title={room ? `Request booking · ${pesoExact(room.nightlyRate * nights)}` : 'Choose a room'}
        disabled={!room}
        loading={pending}
        onPress={() => void run('request', () => request({ resortId: r._id, roomId: room!._id, checkIn: manilaDay(startIn), checkOut: manilaDay(startIn + nights), ...(contactPhone.trim() ? { contactPhone: contactPhone.trim() } : {}), ...(contactFacebook.trim() ? { contactFacebook: contactFacebook.trim() } : {}) }))}
      />
    </View>
  ) : !r.canInquire ? undefined : (
    <View className="gap-2">
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button title="Send inquiry" disabled={!message.trim()} loading={pending} onPress={() => void run('inquiry', () => inquire({ resortId: r._id, message }))} />
    </View>
  );

  return (
    <Screen header={<Header title="Resort" />} footer={footer}>
      <View className="gap-5 px-6">
        <View className="gap-2">
          <Text weight="extrabold" className="text-2xl tracking-tight">
            {r.name}
          </Text>
          <View className="flex-row items-center gap-3">
            <Badge label={TIER_BADGE[r.tier].label} tone={TIER_BADGE[r.tier].tone} />
            <RatingPill value={r.rating} count={r.ratingCount} />
          </View>
          <Text className="text-sm text-muted">{r.description}</Text>
        </View>

        {r.canBookOnline && !sent && <Card className="gap-3">
          <Text weight="bold">Contact for this booking</Text>
          <Text className="text-xs text-muted">The property can use these details to contact you about your stay.</Text>
          <TextInput accessibilityLabel="Phone number (optional)" placeholder="Phone number (optional)" keyboardType="phone-pad" maxLength={40} value={contactPhone} onChangeText={setContactPhone} className="rounded-xl border border-line bg-white px-4 py-3 text-ink" />
          <TextInput accessibilityLabel="Facebook or Messenger link (optional)" placeholder="https://facebook.com/..." autoCapitalize="none" keyboardType="url" maxLength={500} value={contactFacebook} onChangeText={setContactFacebook} className="rounded-xl border border-line bg-white px-4 py-3 text-ink" />
        </Card>}
        {sent ? (
          <Card className="items-center gap-2">
            <CheckCircle2 size={36} color={colors.success} />
            <Text weight="bold" className="text-lg">
              {sent === 'request' ? 'Request sent' : 'Inquiry sent'}
            </Text>
            <Text className="text-center text-sm text-muted">
              {sent === 'request' ? 'The resort will confirm or decline. Once confirmed, pay the deposit from My stays.' : 'The resort will reply to you. You can see it in My stays.'}
            </Text>
          </Card>
        ) : r.canBookOnline ? (
          <>
            <View className="gap-3">
              <Label>Rooms</Label>
              {r.rooms.map((x) => (
                <Pressable
                  key={x._id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: x._id === roomId }}
                  onPress={() => setRoomId(x._id)}
                  className={cn('flex-row items-center gap-4 rounded-card border bg-white p-4', x._id === roomId ? 'border-primary' : 'border-line')}>
                  <BedDouble size={22} color={x._id === roomId ? colors.primary : colors.muted} />
                  <View className="flex-1">
                    <Text weight="bold">{x.name}</Text>
                    <View className="mt-1 flex-row items-center gap-1">
                      <Users size={12} color={colors.muted} />
                      <Text className="text-xs text-muted">Up to {x.capacity}</Text>
                    </View>
                  </View>
                  <Text weight="extrabold" className="text-primary">
                    {pesoExact(x.nightlyRate)}
                    <Text className="text-xs text-muted"> / night</Text>
                  </Text>
                </Pressable>
              ))}
            </View>
            <Card className="gap-3">
              <Label>Check-in</Label>
              <View className="flex-row gap-2">
                <Chip label={`Today (${manilaDay(0).slice(5)})`} selected={startIn === 0} onPress={() => setStartIn(0)} />
                <Chip label={`Tomorrow (${manilaDay(1).slice(5)})`} selected={startIn === 1} onPress={() => setStartIn(1)} />
              </View>
              <Label>Nights</Label>
              <View className="flex-row items-center gap-4">
                <Pressable accessibilityLabel="Fewer nights" disabled={nights <= 1} onPress={() => setNights((n) => n - 1)} className="h-11 w-11 items-center justify-center rounded-full border border-line bg-white">
                  <Minus size={18} color={colors.ink} />
                </Pressable>
                <Text weight="extrabold" className="text-xl">
                  {nights}
                </Text>
                <Pressable accessibilityLabel="More nights" disabled={nights >= 14} onPress={() => setNights((n) => n + 1)} className="h-11 w-11 items-center justify-center rounded-full border border-line bg-white">
                  <Plus size={18} color={colors.ink} />
                </Pressable>
                <Text className="text-sm text-muted">
                  {manilaDay(startIn)} → {manilaDay(startIn + nights)}
                </Text>
              </View>
              <Text className="text-xs text-faint">Pay the resort directly. Kadao only sends the request; the resort can add a TODA pick-up for you.</Text>
            </Card>
          </>
        ) : !r.canInquire ? (
          <Card className="gap-2">
            <Label>Not on Kadao yet</Label>
            <Text className="text-sm text-muted">
              {r.tier === 'pending' ? 'This resort’s business permit is still in process, so it cannot take online bookings yet.' : 'This resort has no business permit on file, so it cannot take online bookings.'} It has no account on Kadao either, so messages cannot reach it here. Contact the resort directly.
            </Text>
          </Card>
        ) : (
          <Card className="gap-3">
            <Label>Send an inquiry</Label>
            <Text className="text-xs text-muted">
              {r.tier === 'pending' ? 'This resort’s business permit is still in process, so it cannot take online bookings yet.' : 'This resort has no business permit on file, so it cannot take online bookings.'}
            </Text>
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
          </Card>
        )}
      </View>
    </Screen>
  );
}
