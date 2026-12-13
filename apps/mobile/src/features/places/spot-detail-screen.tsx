import { useSubmit } from '@kadao/ui/use-submit';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CarFront, Clock3, Images, Info, MapPin, Navigation, Ship, Ticket } from 'lucide-react-native';
import { Linking } from 'react-native';

import { api } from '@kadao/backend/api';

import { Button, DetailScreen, EmptyState, ErrorText, Header, Icon, InfoNote, LoadingState, PhotoViewer, RatingPill, Screen, SectionCard, Text } from '@/components/ui';
import { HStack, VStack } from '@/components/ui/gluestack';
import { LiveMapView } from '@/features/live/live-map-view';
import { pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { spotCover } from '@/lib/photos';
import { useTenant } from '@/lib/session';

const CATEGORY = { beach: 'Beach', falls: 'Waterfalls', landmark: 'Landmark', cave: 'Cave', town: 'Town' } as const;

export function SpotDetailScreen({ slug }: { slug: string }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const spot = useQuery(api.catalog.spot, slug ? { tenantSlug, slug } : 'skip');
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const map = useSubmit(() => t('Could not open maps. Try again.'));

  if (!spot) {
    return (
      <Screen header={<Header title={t('Place details')} />}>
        {slug && spot === undefined ? <LoadingState label={t('Loading place details...')} /> : <EmptyState Icon={MapPin} title={t('That place was not found.')} />}
      </Screen>
    );
  }

  const canBook = launch?.services.rides === true && launch.settingsReady && (launch.faresReady || launch.demoPaymentsAvailable);
  const coordinates = encodeURIComponent(spot.lat + ',' + spot.lng);
  return (
    <DetailScreen hero={{
      image: spotCover(spot.photoKey),
      Icon: MapPin,
      eyebrow: t(CATEGORY[spot.category]),
      title: spot.name,
      subtitle: spot.tagline,
      chips: spot.reviewCount > 0 ? <RatingPill value={spot.rating} count={spot.reviewCount} /> : undefined,
    }} footer={canBook ? (
      <VStack className="w-full max-w-[592px] self-center gap-2">
        {spot.boat ? (
          <Button title={t('Book a boat trip · {amount}', { amount: pesoExact(spot.boat.fare) })} icon={<Icon as={Ship} size="md" className="text-white" />}
            onPress={() => router.push({ pathname: '/tourist/book-ride', params: { to: spot.slug, vehicle: 'boat' } })} />
        ) : null}
        <Button title={t('Book a private ride')} variant={spot.boat ? 'outline' : 'primary'}
          icon={<Icon as={CarFront} size="md" className={spot.boat ? 'text-ink' : 'text-white'} />}
          onPress={() => router.push({ pathname: '/tourist/book-ride', params: { to: spot.slug } })} />
      </VStack>
    ) : undefined}>
      <VStack className="w-full max-w-[640px] self-center gap-4 px-6 pt-3">
        {spot.description.trim() ? (
          <SectionCard Icon={Info} title={t('About this place')}>
            <Text className="text-sm leading-6 text-muted">{spot.description}</Text>
          </SectionCard>
        ) : null}
        {spot.openHours.trim() ? (
          <SectionCard Icon={Clock3} title={t('Opening hours')}>
            <Text className="text-sm text-muted">{spot.openHours}</Text>
          </SectionCard>
        ) : null}
        {spot.entryFee !== null ? (
          <SectionCard Icon={Ticket} title={t('Listed entrance fee')}>
            <Text weight="bold">{pesoExact(spot.entryFee * 100)}</Text>
            <Text className="text-sm text-muted">{t('Paid at the place, separate from the ride fare.')}</Text>
          </SectionCard>
        ) : null}
        {spot.visitorPhotos?.length ? (
          <SectionCard Icon={Images} title={t('Visitor photos')}>
            <PhotoViewer images={spot.visitorPhotos.map((url) => ({ url, alt: spot.name }))}>
              <HStack className="flex-wrap gap-2">
                {spot.visitorPhotos.slice(0, 3).map((url) => (
                  <Image key={url} source={url} contentFit="cover" style={{ width: 72, height: 72, borderRadius: 12 }} />
                ))}
              </HStack>
            </PhotoViewer>
          </SectionCard>
        ) : null}
        <SectionCard Icon={MapPin} title={t('Location')}>
          <LiveMapView height={340} points={[{
            id: spot.slug, label: spot.name, lat: spot.lat, lng: spot.lng, color: colors.primary,
          }]} />
          <Button title={t('Open in maps')} variant="outline" icon={<Icon as={Navigation} size="sm" className="text-primary" />}
            loading={map.pending} onPress={() => {
              void map.run('maps', () => Linking.openURL('https://www.google.com/maps/search/?api=1&query=' + coordinates));
            }} />
          <ErrorText>{map.error}</ErrorText>
        </SectionCard>
        {launch && !canBook ? <InfoNote>{t('Ride bookings are not open yet.')}</InfoNote> : null}
      </VStack>
    </DetailScreen>
  );
}
