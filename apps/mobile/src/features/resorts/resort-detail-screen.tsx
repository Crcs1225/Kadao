import { api } from '@kadao/backend/api';
import { STAY_KIND_LABEL, stayLook } from '@kadao/core';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { BedDouble, CalendarDays, CheckCircle2, Hotel, Images, MapPin, MessageCircle, MessageSquareQuote, Phone, Receipt, Star, TicketPercent } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, View } from 'react-native';

import { FavoriteButton } from '@/components/favorite-button';
import {
  Badge,
  Button,
  Card,
  DetailScreen,
  EmptyState,
  GlassPill,
  Header,
  Icon,
  InfoNote,
  Input,
  Label,
  LoadingState,
  MonthCalendar,
  OptionRow,
  PhotoViewer,
  RatingPill,
  Screen,
  SectionCard,
  Stepper,
  Text,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage, pesoExact } from '@/lib/format';
import { useKeyedMutation } from '@kadao/ui/use-keyed-mutation';
import { stayCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';
import { addDays, canEndOn, tapStayDay } from '@/lib/stay-dates';
import { manilaToday } from '@/lib/time';
import { useListingView } from '@/lib/lead-tracking';
import { ListingContacts } from '@/features/listings/listing-contacts';
import { ListingInquiryForm } from '@/features/listings/listing-inquiry-form';
import { ShareButton } from '@/features/listings/share-button';

import { StayPlaceholder } from './stay-placeholder';
import { TIER_BADGE } from './tier-badge';
import { TownDistance } from './town-distance';

const MAX_NIGHTS = 30;
/** How far ahead a stay can start. */
const CHECK_IN_DAYS = 365;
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
  return <ResortDetail r={resort} />;
}

function ResortDetail({ r }: { r: Resort }) {
  useListingView('resort', r._id);
  const [today] = useState(() => manilaToday());
  const [roomId, setRoomId] = useState<Id<'rooms'> | null>(r.rooms.length === 1 ? r.rooms[0]!._id : null);
  const [checkIn, setCheckIn] = useState(() => addDays(manilaToday(), 1));
  const [nights, setNights] = useState(1);
  const [guests, setGuests] = useState(1);
  const [promoId, setPromoId] = useState<string | null>(null);
  const room = r.rooms.find((x) => x._id === roomId) ?? null;
  const checkOut = addDays(checkIn, nights);
  const photos = r.photos.length > 0 ? r.photos : [stayCover(null, r.demoMedia, 900)].filter((p): p is string => p !== null);

  const gallery = photos.map((url) => ({ url, alt: r.name }));
  const tier = TIER_BADGE[r.tier];

  return (
    <DetailScreen
      wrapHero={(hero) => <PhotoViewer images={gallery}>{hero}</PhotoViewer>}
      hero={{
        image: photos[0] ?? null,
        Icon: Hotel,
        gradient: 'ride',
        eyebrow: STAY_KIND_LABEL[stayLook(r.stayType, r.name).kind],
        placeholder: <StayPlaceholder stayType={r.stayType} name={r.name} iconSize={84} />,
        title: r.name,
        subtitle: r.description,
        right: (
          <View className="flex-row items-center gap-2">
            {gallery.length > 1 ? (
              <GlassPill>
                <Icon as={Images} size="xs" className="text-ink" />
                <Text weight="bold" className="text-xs">
                  {gallery.length}
                </Text>
              </GlassPill>
            ) : null}
            <ShareButton kind="resort" listingId={r._id} name={r.name} />
            <FavoriteButton kind="stay" targetId={r._id} label={r.name} />
          </View>
        ),
        chips: (
          <>
            {tier ? <Badge label={tier.label} tone={tier.tone} /> : null}
            <TownDistance km={r.kmFromTown} />
            {r.trusted ? <Badge label="Kadao Trusted" tone="warning" /> : null}
            <RatingPill value={r.rating} count={r.ratingCount} />
          </>
        ),
      }}>
      <View className="gap-5 px-6 pt-3">
        {r.demoMedia && r.photos.length === 0 ? <Text className="-mt-2 text-xs text-faint">Sample photo: it does not show the actual place.</Text> : null}
        {r.location ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => void openMap(r.location!, r.name)}
            className="flex-row items-center gap-2 self-start rounded-full bg-white px-3 py-2 active:opacity-80">
            <MapPin size={14} color={colors.primary} />
            <Text weight="semibold" className="text-xs text-primary">Open in maps</Text>
          </Pressable>
        ) : null}

        {r.canBookOnline ? (
          <>
            <SectionCard Icon={BedDouble} title="Choose a room" index={1}>
              {r.rooms.length === 0 ? <Text className="text-sm text-muted">No rooms listed yet.</Text> : null}
              <View className="gap-2">
                {r.rooms.map((x) => (
                  <RoomOption key={x._id} room={x} selected={x._id === roomId} onPress={() => {
                    setRoomId(x._id);
                    setGuests((g) => Math.min(g, x.capacity));
                  }} />
                ))}
              </View>
            </SectionCard>

            {r.promos.length > 0 ? (
              <SectionCard Icon={TicketPercent} title="Promotions" tone="success">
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
                      className={cn('flex-row items-center gap-3 rounded-input border p-4', active ? 'border-primary bg-primary-soft' : 'border-line bg-white', reason ? 'opacity-60' : '')}>
                      <TicketPercent size={22} color={colors.primary} />
                      <View className="flex-1">
                        <Text weight="bold">{p.flatAmount !== undefined ? `${pesoExact(p.flatAmount)} off` : `${p.percent}% off`} · {p.name}</Text>
                        <Text className="text-xs text-muted">{dayLabel(p.from)} to {dayLabel(p.through)}{reason ? ` · ${reason}` : active ? ' · Selected' : ''}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </SectionCard>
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
            ) : r.rooms.length > 0 ? <InfoNote>Choose a room to see dates and the price.</InfoNote> : null}
          </>
        ) : (
          <Inquiry r={r} />
        )}

        <Reviews resortId={r._id} />
      </View>
    </DetailScreen>
  );
}

function RoomOption({ room, selected, onPress }: { room: Room; selected: boolean; onPress: () => void }) {
  const units = `${room.units} ${room.units === 1 ? 'room' : 'rooms'} of this type`;
  return (
    <OptionRow
      title={room.name}
      detail={`Up to ${room.capacity} guests · ${pesoExact(room.nightlyRate)} / night · ${units}${room.description ? `\n${room.description}` : ''}`}
      selected={selected}
      onPress={onPress}
      leading={
        room.photos[0] ? (
          <PhotoViewer images={room.photos.map((url) => ({ url, alt: room.name }))}>
            <Image source={{ uri: room.photos[0] }} style={{ width: 52, height: 52, borderRadius: 14 }} contentFit="cover" />
          </PhotoViewer>
        ) : (
          <View className="h-[52px] w-[52px] items-center justify-center rounded-input bg-white">
            <Icon as={BedDouble} size="lg" className="text-primary" />
          </View>
        )
      }
    />
  );
}

const monthAfter = (first: string) => `${addDays(first, 31).slice(0, 7)}-01`;

function StayDay({ label, day, active }: { label: string; day: string; active: boolean }) {
  return (
    <View className={cn('flex-1 items-center rounded-2xl border-2 py-2', active ? 'border-primary bg-primary-soft' : 'border-line bg-white')}>
      <Label>{label}</Label>
      <Text weight="bold">{day}</Text>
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
  const [choosingEnd, setChoosingEnd] = useState(false);
  const [month, setMonth] = useState(`${checkIn.slice(0, 7)}-01`);
  // This month and the next, for a stay over the month's end.
  const days = useQuery(api.resorts.availability, { resortId, roomId: room._id, checkIn: month, checkOut: monthAfter(monthAfter(month)) });
  const full = useMemo(() => new Set((days ?? []).filter((d) => d.available === 0 && d.date >= today).map((d) => d.date)), [days, today]);

  function tap(day: string) {
    const next = tapStayDay({ checkIn, nights, choosingEnd }, day, full, MAX_NIGHTS);
    props.setCheckIn(next.checkIn);
    props.setNights(next.nights);
    setChoosingEnd(next.choosingEnd);
  }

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
      <View>
        <Card className="items-center gap-2">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-success-soft">
            <Icon as={CheckCircle2} className="h-8 w-8 text-success" />
          </View>
          <Text weight="bold" className="text-lg">Request sent</Text>
          <Text className="text-center text-sm text-muted">The resort will confirm or decline. Once confirmed, pay the deposit from My stays.</Text>
          <Button title="See my stays" variant="secondary" className="mt-2 self-stretch" onPress={() => router.replace('/tourist/resorts/stays')} />
        </Card>
      </View>
    );
  }

  return (
    <View className="gap-5">
      <SectionCard Icon={CalendarDays} title="Dates" tone="accent" index={2}>
        <View className="flex-row gap-2">
          <StayDay label="Check-in" day={dayLabel(checkIn)} active={!choosingEnd} />
          <StayDay label="Check-out" day={dayLabel(checkOut)} active={choosingEnd} />
        </View>
        <Text accessibilityLiveRegion="polite" className="text-center text-sm text-muted">{choosingEnd ? 'Now tap the day you leave.' : `${nights} ${nights === 1 ? 'night' : 'nights'}. Tap a day to change your dates.`}</Text>
        <MonthCalendar
          min={today}
          max={addDays(today, CHECK_IN_DAYS)}
          start={checkIn}
          end={checkOut}
          onMonth={setMonth}
          onPress={tap}
          mark={(day) => (full.has(day) ? { look: 'full', note: 'full', off: !(choosingEnd && canEndOn(checkIn, day, full, MAX_NIGHTS)) } : undefined)}
        />
        {full.size ? <Text className="text-xs text-muted">Crossed-out days are fully booked.</Text> : null}
        <View className="flex-row items-center justify-between border-t border-line pt-3">
          <Text weight="semibold">Guests <Text className="text-sm text-muted">(up to {room.capacity})</Text></Text>
          <Stepper label="guests" value={guests} min={1} max={room.capacity} onChange={props.setGuests} />
        </View>
      </SectionCard>

      <SectionCard Icon={Receipt} title="Stay quote" tone="success" index={3}>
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
      </SectionCard>

      <SectionCard Icon={Phone} title="Contact for this booking" hint="Optional" tone="pink" index={4}>
        <Text className="text-xs text-muted">The property can use these to reach you about your stay. Left blank, your account phone is used.</Text>
        <Input accessibilityLabel="Phone number (optional)" placeholder="Phone number (optional)" keyboardType="phone-pad" maxLength={40} value={phone} onChangeText={setPhone} />
        <Input accessibilityLabel="Facebook or Messenger link (optional)" placeholder="https://facebook.com/... (optional)" autoCapitalize="none" keyboardType="url" maxLength={500} value={facebook} onChangeText={setFacebook} />
      </SectionCard>

      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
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
  const why = r.tier === 'pending' ? 'This stay’s business permit is still in process, so it cannot take online bookings yet.' : 'This stay has no business permit on file, so it cannot take online bookings.';

  if (!r.canInquire) {
    if (r.freeListing || (r.contacts && Object.keys(r.contacts).length > 0)) {
      return (
        <View className="gap-3">
          <ListingContacts kind="resort" listingId={r._id} name={r.name} contacts={r.contacts} />
          {r.freeListing ? <ListingInquiryForm kind="resort" listingId={r._id} name={r.name} /> : null}
        </View>
      );
    }
    return (
      <InfoNote tone="warning">{`${why} It has no account on Kadao either, so messages cannot reach it here. Contact the stay directly.`}</InfoNote>
    );
  }
  if (sent) {
    return (
      <Card className="items-center gap-2">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-success-soft">
            <Icon as={CheckCircle2} className="h-8 w-8 text-success" />
          </View>
          <Text weight="bold" className="text-lg">Inquiry sent</Text>
          <Text className="text-center text-sm text-muted">The stay will reply to you. You can see it in My stays.</Text>
          <Button title="See my stays" variant="secondary" className="mt-2 self-stretch" onPress={() => router.replace('/tourist/resorts/stays')} />
      </Card>
    );
  }
  return (
    <View className="gap-3">
      <SectionCard Icon={MessageCircle} title="Send an inquiry" index={1}>
        <InfoNote tone="warning">{why}</InfoNote>
        <Input multiline maxLength={500} value={message} onChangeText={setMessage} placeholder="Dates, number of guests, questions…" accessibilityLabel="Inquiry message" />
      </SectionCard>
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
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
    <SectionCard Icon={MessageSquareQuote} title="Guest reviews" tone="accent">
      {results.map((rv) => (
        <View key={rv.id} className="gap-2 rounded-input bg-cream p-3">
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
            <View className="flex-row gap-2 rounded-xl bg-white p-3">
              <MessageSquareQuote size={14} color={colors.muted} />
              <Text className="flex-1 text-xs">Reply from the resort: {rv.reply}</Text>
            </View>
          ) : null}
        </View>
      ))}
      {status === 'CanLoadMore' || status === 'LoadingMore' ? <Button title="More reviews" variant="outline" loading={status === 'LoadingMore'} onPress={() => loadMore(5)} /> : null}
    </SectionCard>
  );
}

function openMap({ lat, lng }: { lat: number; lng: number }, name: string) {
  const label = encodeURIComponent(name);
  const url = Platform.OS === 'ios' ? `maps:0,0?q=${label}@${lat},${lng}` : `geo:${lat},${lng}?q=${lat},${lng}(${label})`;
  return Linking.openURL(url).catch(() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`));
}
