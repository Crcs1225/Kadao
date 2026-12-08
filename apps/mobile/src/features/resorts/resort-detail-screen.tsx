import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { BedDouble, CheckCircle2, MapPin, MessageSquareQuote, Minus, Plus, Star, TicketPercent, Users } from 'lucide-react-native';
import { useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';

import { FavoriteButton } from '@/components/favorite-button';
import { Badge, Button, Card, Chip, Header, Label, RatingPill, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@/lib/keyed-mutation';
import { stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { manilaToday } from '@/lib/time';

import { TIER_BADGE } from './tier-badge';

const DAY = 86_400_000;
const MAX_NIGHTS = 30;
const CHECK_IN_DAYS = 60;
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);
const shortDay = new Intl.DateTimeFormat('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayLabel = (day: string) => shortDay.format(new Date(day));

type Resort = NonNullable<ReturnType<typeof useQuery<typeof api.resorts.get>>>;
type Room = Resort['rooms'][number];

/** Resort detail (D-08): photos, rooms, live price for the dates, promotions, reviews. Verified: request a booking; others: send an inquiry. */
export function ResortDetailScreen({ resortId }: { resortId: Id<'resorts'> }) {
  const { onDate } = useTenant();
  const resort = useQuery(api.resorts.get, { resortId, onDate });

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
  return <ResortDetail r={resort} />;
}

function ResortDetail({ r }: { r: Resort }) {
  const [today] = useState(() => manilaToday());
  const [roomId, setRoomId] = useState<Id<'rooms'> | null>(r.rooms.length === 1 ? r.rooms[0]!._id : null);
  const [checkIn, setCheckIn] = useState(() => addDays(manilaToday(), 1));
  const [nights, setNights] = useState(1);
  const [guests, setGuests] = useState(1);
  const [promoId, setPromoId] = useState<string | null>(null);
  const room = r.rooms.find((x) => x._id === roomId) ?? null;
  const checkOut = addDays(checkIn, nights);
  const photos = r.photos.length > 0 ? r.photos : [stayCover(null, r.demoMedia, 900)].filter((p): p is string => p !== null);

  return (
    <Screen header={<Header title={r.name} right={<FavoriteButton kind="stay" targetId={r._id} label={r.name} />} />}>
      <View className="gap-5">
        {photos.length > 0 ? (
          <ScrollView horizontal pagingEnabled={photos.length > 1} showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 px-6">
            {photos.map((uri) => (
              <Image key={uri} source={{ uri }} accessibilityLabel={`${r.name} photo`} style={{ width: photos.length > 1 ? 300 : 340, height: 210, borderRadius: 24 }} contentFit="cover" transition={200} />
            ))}
          </ScrollView>
        ) : null}
        {r.demoMedia && r.photos.length === 0 ? <Text className="-mt-3 px-6 text-xs text-faint">Sample photo: it does not show the actual place.</Text> : null}

        <View className="gap-2 px-6">
          <Text weight="extrabold" className="text-2xl tracking-tight">{r.name}</Text>
          <View className="flex-row flex-wrap items-center gap-3">
            <Badge label={TIER_BADGE[r.tier].label} tone={TIER_BADGE[r.tier].tone} />
            <RatingPill value={r.rating} count={r.ratingCount} />
          </View>
          <Text className="text-sm text-muted">{r.description}</Text>
          {r.location ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => void openMap(r.location!, r.name)}
              className="mt-1 flex-row items-center gap-2 self-start rounded-full bg-white px-3 py-2 active:opacity-80">
              <MapPin size={14} color={colors.primary} />
              <Text weight="semibold" className="text-xs text-primary">Open in maps</Text>
            </Pressable>
          ) : null}
        </View>

        {r.canBookOnline ? (
          <>
            <View className="gap-3 px-6">
              <Label>Rooms</Label>
              {r.rooms.length === 0 ? <Text className="text-sm text-muted">No rooms listed yet.</Text> : null}
              {r.rooms.map((x) => (
                <RoomCard key={x._id} room={x} selected={x._id === roomId} onPress={() => {
                  setRoomId(x._id);
                  setGuests((g) => Math.min(g, x.capacity));
                }} />
              ))}
            </View>

            {r.promos.length > 0 ? (
              <View className="gap-2 px-6">
                <Label>Promotions</Label>
                {r.promos.map((p) => {
                  const lastNight = addDays(checkOut, -1);
                  const reason = p.used ? 'Already used' : p.roomId && p.roomId !== roomId ? 'Other room type' : checkIn < p.from || lastNight > p.through ? 'Not for these dates' : null;
                  const active = promoId === p.id && reason === null;
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: active, disabled: reason !== null }}
                      disabled={reason !== null}
                      onPress={() => setPromoId(active ? null : p.id)}
                      className={cn('flex-row items-center gap-3 rounded-card border p-4', active ? 'border-primary bg-primary-soft' : 'border-line bg-white', reason ? 'opacity-60' : '')}>
                      <TicketPercent size={22} color={colors.primary} />
                      <View className="flex-1">
                        <Text weight="bold">{p.flatAmount !== undefined ? `${pesoExact(p.flatAmount)} off` : `${p.percent}% off`} · {p.name}</Text>
                        <Text className="text-xs text-muted">{dayLabel(p.from)} to {dayLabel(p.through)}{reason ? ` · ${reason}` : active ? ' · Selected' : ''}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {room ? (
              <StayRequest
                resortId={r._id}
                room={room}
                today={today}
                checkIn={checkIn}
                setCheckIn={setCheckIn}
                nights={nights}
                setNights={setNights}
                guests={guests}
                setGuests={setGuests}
                promoId={promoId && r.promos.some((p) => p.id === promoId) ? promoId : null}
                onPromoUsed={() => setPromoId(null)}
              />
            ) : r.rooms.length > 0 ? <Text className="px-6 text-sm text-muted">Choose a room to see dates and the price.</Text> : null}
          </>
        ) : (
          <Inquiry r={r} />
        )}

        <Reviews resortId={r._id} />
      </View>
    </Screen>
  );
}

function RoomCard({ room, selected, onPress }: { room: Room; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={cn('gap-3 rounded-card border bg-white p-4', selected ? 'border-primary' : 'border-line')}>
      {room.photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
          {room.photos.map((uri) => <Image key={uri} source={{ uri }} style={{ width: 140, height: 96, borderRadius: 14 }} contentFit="cover" />)}
        </ScrollView>
      ) : null}
      <View className="flex-row items-center gap-4">
        <BedDouble size={22} color={selected ? colors.primary : colors.muted} />
        <View className="flex-1">
          <Text weight="bold">{room.name}</Text>
          <View className="mt-1 flex-row items-center gap-1">
            <Users size={12} color={colors.muted} />
            <Text className="text-xs text-muted">Up to {room.capacity} · {room.units} {room.units === 1 ? 'room' : 'rooms'} of this type</Text>
          </View>
        </View>
        <Text weight="extrabold" className="text-primary">
          {pesoExact(room.nightlyRate)}
          <Text className="text-xs text-muted"> / night</Text>
        </Text>
      </View>
      {room.description ? <Text className="text-xs text-muted">{room.description}</Text> : null}
    </Pressable>
  );
}

function Stepper({ label, value, min, max, onChange, suffix }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void; suffix?: ReactNode }) {
  return (
    <View className="flex-row items-center gap-4">
      <Pressable accessibilityLabel={`Fewer ${label}`} disabled={value <= min} onPress={() => onChange(value - 1)} className={cn('h-11 w-11 items-center justify-center rounded-full border border-line bg-white', value <= min && 'opacity-40')}>
        <Minus size={18} color={colors.ink} />
      </Pressable>
      <Text weight="extrabold" className="min-w-6 text-center text-xl" accessibilityLabel={`${value} ${label}`}>{value}</Text>
      <Pressable accessibilityLabel={`More ${label}`} disabled={value >= max} onPress={() => onChange(value + 1)} className={cn('h-11 w-11 items-center justify-center rounded-full border border-line bg-white', value >= max && 'opacity-40')}>
        <Plus size={18} color={colors.ink} />
      </Pressable>
      {suffix}
    </View>
  );
}

function StayRequest(props: {
  resortId: Id<'resorts'>; room: Room; today: string;
  checkIn: string; setCheckIn: (d: string) => void; nights: number; setNights: (n: number) => void;
  guests: number; setGuests: (n: number) => void; promoId: string | null; onPromoUsed: () => void;
}) {
  const { resortId, room, today, checkIn, nights, guests, promoId } = props;
  const checkOut = addDays(checkIn, nights);
  const quote = useQuery(api.resorts.quoteStay, { resortId, roomId: room._id, checkIn, checkOut, promoId });
  const request = useKeyedMutation(api.resorts.request);
  const [phone, setPhone] = useState('');
  const [facebook, setFacebook] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [days] = useState(() => Array.from({ length: CHECK_IN_DAYS }, (_, i) => addDays(today, i)));

  async function submit() {
    if (inFlight.current || !quote?.available || quote.promotionUnavailable) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await request({
        resortId, roomId: room._id, checkIn, checkOut, guests, promoId, expectedTotal: quote.total,
        ...(phone.trim() ? { contactPhone: phone.trim() } : {}),
        ...(facebook.trim() ? { contactFacebook: facebook.trim() } : {}),
      });
      if (promoId) props.onPromoUsed();
      setSent(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <View className="px-6">
        <Card className="items-center gap-2">
          <CheckCircle2 size={36} color={colors.success} />
          <Text weight="bold" className="text-lg">Request sent</Text>
          <Text className="text-center text-sm text-muted">The resort will confirm or decline. Once confirmed, pay the deposit from My stays.</Text>
          <Button title="See my stays" variant="secondary" className="mt-2 self-stretch" onPress={() => router.replace('/tourist/resorts/stays')} />
        </Card>
      </View>
    );
  }

  return (
    <View className="gap-4 px-6">
      <Card className="gap-3">
        <Label>Check-in</Label>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
          {days.map((d, i) => (
            <Chip key={d} label={i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayLabel(d)} selected={checkIn === d} onPress={() => props.setCheckIn(d)} />
          ))}
        </ScrollView>
        <Label>Nights</Label>
        <Stepper label="nights" value={nights} min={1} max={MAX_NIGHTS} onChange={props.setNights} suffix={<Text className="flex-1 text-sm text-muted">{dayLabel(checkIn)} → {dayLabel(checkOut)}</Text>} />
        <Label>Guests (max {room.capacity})</Label>
        <Stepper label="guests" value={guests} min={1} max={room.capacity} onChange={props.setGuests} />
      </Card>

      <Card className="gap-2">
        <Label>Stay quote</Label>
        {quote === undefined ? <ActivityIndicator color={colors.primary} /> : quote === null ? (
          <Text className="text-sm text-danger">Choose between 1 and {MAX_NIGHTS} nights from today.</Text>
        ) : !quote.available ? (
          <Text className="text-sm text-danger">One or more nights are full. Choose other dates or another room.</Text>
        ) : (
          <>
            <View className="flex-row justify-between gap-3">
              <Text className="flex-1 text-sm text-muted">{nights} {nights === 1 ? 'night' : 'nights'} at {pesoExact(quote.nightlyRate)}</Text>
              <Text weight="semibold" className="text-sm">{pesoExact(quote.total + quote.discount)}</Text>
            </View>
            {quote.discount > 0 ? (
              <View className="flex-row justify-between gap-3">
                <Text className="flex-1 text-sm text-success">{quote.promoName ?? 'Promotion'}</Text>
                <Text weight="bold" className="text-sm text-success">−{pesoExact(quote.discount)}</Text>
              </View>
            ) : null}
            <View className="flex-row justify-between gap-3 border-t border-line pt-2">
              <Text weight="extrabold">Stay total</Text>
              <Text weight="extrabold" className="text-lg">{pesoExact(quote.total)}</Text>
            </View>
          </>
        )}
        {quote?.promotionUnavailable ? <Text className="text-sm text-danger">This promotion is unavailable. Remove it or choose another.</Text> : null}
      </Card>

      <Card className="gap-3">
        <Text weight="bold">Contact for this booking</Text>
        <Text className="text-xs text-muted">The property can use these to reach you about your stay. Left blank, your account phone is used.</Text>
        <TextInput accessibilityLabel="Phone number (optional)" placeholder="Phone number (optional)" placeholderTextColor={colors.faint} keyboardType="phone-pad" maxLength={40} value={phone} onChangeText={setPhone} className="rounded-xl border border-line bg-white px-4 py-3 font-sans text-ink" />
        <TextInput accessibilityLabel="Facebook or Messenger link (optional)" placeholder="https://facebook.com/..." placeholderTextColor={colors.faint} autoCapitalize="none" keyboardType="url" maxLength={500} value={facebook} onChangeText={setFacebook} className="rounded-xl border border-line bg-white px-4 py-3 font-sans text-ink" />
      </Card>

      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button
        title={quote?.available ? `Request this room · ${pesoExact(quote.total)}` : 'Request this room'}
        disabled={!quote?.available || quote.promotionUnavailable}
        loading={busy}
        onPress={() => void submit()}
      />
      <Text className="text-xs text-muted">The resort confirms first. Then you pay its deposit and Kadao’s fee in the app; the rest at check-in.</Text>
    </View>
  );
}

function Inquiry({ r }: { r: Resort }) {
  const inquire = useMutation(api.resorts.inquire);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const why = r.tier === 'pending' ? 'This resort’s business permit is still in process, so it cannot take online bookings yet.' : 'This resort has no business permit on file, so it cannot take online bookings.';

  if (!r.canInquire) {
    return (
      <View className="px-6">
        <Card className="gap-2">
          <Label>Not on Kadao yet</Label>
          <Text className="text-sm text-muted">{why} It has no account on Kadao either, so messages cannot reach it here. Contact the resort directly.</Text>
        </Card>
      </View>
    );
  }
  if (sent) {
    return (
      <View className="px-6">
        <Card className="items-center gap-2">
          <CheckCircle2 size={36} color={colors.success} />
          <Text weight="bold" className="text-lg">Inquiry sent</Text>
          <Text className="text-center text-sm text-muted">The resort will reply to you. You can see it in My stays.</Text>
          <Button title="See my stays" variant="secondary" className="mt-2 self-stretch" onPress={() => router.replace('/tourist/resorts/stays')} />
        </Card>
      </View>
    );
  }
  return (
    <View className="gap-3 px-6">
      <Card className="gap-3">
        <Label>Send an inquiry</Label>
        <Text className="text-xs text-muted">{why}</Text>
        <TextInput
          multiline
          maxLength={500}
          value={message}
          onChangeText={setMessage}
          placeholder="Dates, number of guests, questions…"
          placeholderTextColor={colors.faint}
          className="min-h-28 rounded-field bg-cream p-4 font-sans text-base text-ink"
          textAlignVertical="top"
          accessibilityLabel="Inquiry message"
        />
      </Card>
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button title="Send inquiry" disabled={!message.trim()} loading={busy} onPress={() => {
        setBusy(true);
        setError(null);
        inquire({ resortId: r._id, message })
          .then(() => setSent(true), (e: unknown) => setError(errorMessage(e)))
          .finally(() => setBusy(false));
      }} />
    </View>
  );
}

function Reviews({ resortId }: { resortId: Id<'resorts'> }) {
  const { results, status, loadMore } = usePaginatedQuery(api.resorts.approvedReviewPage, { resortId }, { initialNumItems: 5 });
  if (status === 'LoadingFirstPage' || results.length === 0) return null;
  return (
    <View className="gap-3 px-6">
      <Label>Guest reviews</Label>
      {results.map((rv) => (
        <Card key={rv.id} className="gap-2">
          <View className="flex-row items-center gap-1">
            {Array.from({ length: 5 }, (_, i) => <Star key={i} size={14} color={colors.star} fill={i < rv.rating ? colors.star : 'transparent'} />)}
            <Text className="ml-2 text-xs text-muted">{dayLabel(new Date(rv.createdAt + 8 * 3_600_000).toISOString().slice(0, 10))}</Text>
          </View>
          {rv.comment ? <Text className="text-sm">{rv.comment}</Text> : null}
          {rv.photos.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {rv.photos.map((uri) => <Image key={uri} source={{ uri }} style={{ width: 88, height: 88, borderRadius: 12 }} contentFit="cover" />)}
            </ScrollView>
          ) : null}
          {rv.reply ? (
            <View className="flex-row gap-2 rounded-xl bg-cream p-3">
              <MessageSquareQuote size={14} color={colors.muted} />
              <Text className="flex-1 text-xs">Reply from the resort: {rv.reply}</Text>
            </View>
          ) : null}
        </Card>
      ))}
      {status === 'CanLoadMore' || status === 'LoadingMore' ? <Button title="More reviews" variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(5)} /> : null}
    </View>
  );
}

function openMap({ lat, lng }: { lat: number; lng: number }, name: string) {
  const label = encodeURIComponent(name);
  const url = Platform.OS === 'ios' ? `maps:0,0?q=${label}@${lat},${lng}` : `geo:${lat},${lng}?q=${lat},${lng}(${label})`;
  return Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
}
