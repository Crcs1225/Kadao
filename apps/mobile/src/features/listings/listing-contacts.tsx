import { CONTACT_CHANNELS, type ContactChannel, type LeadListingKind } from '@kadao/core';
import { Camera, Globe, MessageCircle, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';

import { Box, Pressable } from '@/components/ui/gluestack';
import { Card, Icon, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { useTrackLead } from '@/lib/lead-tracking';

const ICON = { facebook: MessageCircle, instagram: Camera, website: Globe, phone: Phone } as const;

/**
 * A free listing's own contact links (not a Kadao partner yet). Each tap is counted before the link
 * opens, so Kadao can show the business the guests it sent.
 */
export function ListingContacts({ kind, listingId, name, contacts }: {
  kind: LeadListingKind; listingId: string; name: string; contacts: Partial<Record<ContactChannel, string>> | null | undefined;
}) {
  const t = useT();
  const track = useTrackLead();
  const channels = CONTACT_CHANNELS.filter((c) => contacts?.[c]);
  if (!contacts || channels.length === 0) return null;
  const label = { facebook: t('Facebook'), instagram: t('Instagram'), website: t('Website'), phone: t('Call {phone}', { phone: contacts.phone ?? '' }) };
  return (
    <Card className="gap-3">
      <Text weight="bold" className="text-base">{t('Contact {name} directly', { name })}</Text>
      <Text className="text-sm text-muted">
        {kind === 'resort'
          ? t('{name} is not taking bookings on Kadao yet. Message or call them to ask about rooms, prices and availability.', { name })
          : t('{name} is not taking orders on Kadao yet. Message or call them to ask about tables, the menu and opening hours.', { name })}
      </Text>
      <Box className="flex-row flex-wrap gap-2">
        {channels.map((channel) => (
          <Pressable
            key={channel}
            accessibilityRole="link"
            onPress={() => {
              void track({ kind, listingId, event: 'contact', channel });
              void Linking.openURL(channel === 'phone' ? `tel:${contacts[channel]}` : contacts[channel]!);
            }}
            className="min-h-11 flex-row items-center gap-2 rounded-full border border-line bg-white px-4 active:opacity-80">
            <Icon as={ICON[channel]} size="sm" className="text-primary" />
            <Text weight="semibold" className="text-sm text-ink">{label[channel]}</Text>
          </Pressable>
        ))}
      </Box>
    </Card>
  );
}
