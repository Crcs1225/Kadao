import { CONTACT_CHANNELS, type ContactChannel, type LeadListingKind } from '@kadao/core';
import { Globe, Phone } from 'lucide-react-native';
import { Linking } from 'react-native';

import { Box, Pressable } from '@/components/ui/gluestack';
import { Card, Icon, Text } from '@/components/ui';
import { FacebookLogo, InstagramLogo } from '@/components/ui/social-icons';
import { useT } from '@/lib/i18n';
import { useTrackLead } from '@/lib/lead-tracking';

const ICON = {
  facebook: <FacebookLogo />,
  instagram: <InstagramLogo />,
  website: <Icon as={Globe} size="md" className="text-primary" />,
  phone: <Icon as={Phone} size="md" className="text-primary" />,
} as const;

/**
 * A free listing's own contact links (not a Kadao partner yet). Each tap is counted before the link
 * opens, so Kadao can show the business the guests it sent.
 */
export function ListingContacts({ kind, listingId, contacts }: {
  kind: LeadListingKind; listingId: string; contacts: Partial<Record<ContactChannel, string>> | null | undefined;
}) {
  const t = useT();
  const track = useTrackLead();
  const channels = CONTACT_CHANNELS.filter((c) => contacts?.[c]);
  if (!contacts || channels.length === 0) return null;
  const label = { facebook: t('Facebook'), instagram: t('Instagram'), website: t('Website'), phone: t('Call {phone}', { phone: contacts.phone ?? '' }) };
  return (
    <Card className="gap-3">
      <Text weight="bold" className="text-base">{kind === 'restaurant' ? t('Interested to eat here? Start your booking now:') : t('Interested to stay? Start your booking now:')}</Text>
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
            {ICON[channel]}
            <Text weight="semibold" className="text-sm text-ink">{label[channel]}</Text>
          </Pressable>
        ))}
      </Box>
    </Card>
  );
}
