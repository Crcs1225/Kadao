import { api } from '@kadao/backend/api';
import { CONTACT_CHANNELS } from '@kadao/core';
import { useQuery } from 'convex/react';
import { Globe, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';

import { Avatar, Badge, Text } from '@/components/ui';
import { Card, HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { FacebookLogo, InstagramLogo } from '@/components/ui/social-icons';
import { ListingInquiryForm } from '@/features/listings/listing-inquiry-form';
import { useT } from '@/lib/i18n';
import { useTenant } from '@/lib/session';

const ICON = {
  facebook: <FacebookLogo />,
  instagram: <InstagramLogo />,
  website: <Icon as={Globe} size="md" className="text-primary" />,
  phone: <Icon as={Phone} size="md" className="text-primary" />,
} as const;

/**
 * Guides and drivers listed without a Kadao account (decided 2026-12-17). Guides are reached through their own contacts;
 * for a driver, tourists ask for a ride and Kadao's staff call the driver.
 */
export function FreePeople({ needle }: { needle: string }) {
  const t = useT();
  const { tenantSlug } = useTenant();
  const listed = useQuery(api.freePeople.listed, { tenantSlug });
  const matches = (...texts: string[]) => texts.join(' ').toLowerCase().includes(needle);
  const guides = (listed?.guides ?? []).filter((g) => matches(g.name, ...g.specialties));
  const drivers = (listed?.drivers ?? []).filter((d) => matches(d.name, d.vehicle));
  const vehicle = { tricycle: t('Tricycle'), boat: t('Boat'), car: t('Car'), van: t('Van') };
  return (
    <>
      {guides.length ? (
        <VStack className="gap-1 pt-2">
          <Text weight="extrabold" className="text-xl">{t('More local guides')}</Text>
          <Text className="text-sm text-muted">{t('Contact them directly to agree on the day, the plan and the price.')}</Text>
        </VStack>
      ) : null}
      {guides.map((g) => (
        <Card key={g.id} size="sm">
          <HStack className="items-center gap-3">
            <Avatar name={g.name} size={52} photoUrl={g.photoUrl} />
            <VStack className="min-w-0 flex-1 gap-1">
              <Text weight="extrabold" className="text-lg">{g.name}</Text>
              {g.certified ? <HStack><Badge label={t('Certified')} tone="success" /></HStack> : null}
            </VStack>
          </HStack>
          {g.description ? <Text className="text-sm leading-5 text-muted">{g.description}</Text> : null}
          {g.specialties.length ? <Text className="text-sm text-primary">{g.specialties.join(' · ')}</Text> : null}
          <HStack className="flex-wrap gap-2">
            {CONTACT_CHANNELS.flatMap((channel) => {
              const value = g.contacts[channel];
              if (!value) return [];
              const label = { facebook: t('Facebook'), instagram: t('Instagram'), website: t('Website'), phone: t('Call {phone}', { phone: value }) }[channel];
              return [(
                <Pressable key={channel} accessibilityRole="link" onPress={() => void Linking.openURL(channel === 'phone' ? `tel:${value}` : value)}
                  className="min-h-11 flex-row items-center gap-2 rounded-full border border-line bg-white px-4 active:opacity-80">
                  {ICON[channel]}
                  <Text weight="semibold" className="text-sm text-ink">{label}</Text>
                </Pressable>
              )];
            })}
          </HStack>
        </Card>
      ))}
      {drivers.length ? (
        <VStack className="gap-1 pt-2">
          <Text weight="extrabold" className="text-xl">{t('Local drivers')}</Text>
          <Text className="text-sm text-muted">{t('Tell us when and where. Kadao asks the driver, then calls or texts you with the answer and the price.')}</Text>
        </VStack>
      ) : null}
      {drivers.map((d) => (
        <VStack key={d.id} className="gap-3">
          <Card size="sm">
            <HStack className="items-center gap-3">
              <Avatar name={d.name} size={52} photoUrl={d.photoUrl} />
              <VStack className="min-w-0 flex-1 gap-1">
                <Text weight="extrabold" className="text-lg">{d.name}</Text>
                <Text className="text-sm text-muted">{[vehicle[d.vehicle], d.seats ? t('{count} seats', { count: d.seats }) : ''].filter(Boolean).join(' · ')}</Text>
              </VStack>
            </HStack>
            {d.description ? <Text className="text-sm leading-5 text-muted">{d.description}</Text> : null}
          </Card>
          <ListingInquiryForm kind="driver" listingId={d.id} name={d.name} />
        </VStack>
      ))}
    </>
  );
}

/** Whether anyone is listed: the guides page is then not empty even without a bookable guide. */
export function useHasFreePeople() {
  const { tenantSlug } = useTenant();
  const listed = useQuery(api.freePeople.listed, { tenantSlug });
  return Boolean(listed && (listed.guides.length || listed.drivers.length));
}
