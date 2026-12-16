import { api } from '@kadao/backend/api';
import { dayText } from '@kadao/core';
import { useQuery } from 'convex/react';
import { Box } from '@/components/ui/gluestack';

import { Badge, Card, Label, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { manilaToday } from '@/lib/time';

/** G-09: what Kadao brought this partner in the last 30 days (their own numbers). */
export function PartnerTrafficCard() {
  const t = useT();
  const d = useQuery(api.traffic.mine, {});
  if (!d) return null;
  const rides = d.bookings + d.booked;
  const before = d.previous.bookings + d.previous.booked;
  const stats: [string, number, number][] = d.kind === 'driver'
    ? [[t('Rides'), rides, before]]
    : [[t('Page views'), d.views, d.previous.views], [t('Inquiries'), d.inquiries, d.previous.inquiries], [t('Bookings'), rides, before]];
  return (
    <Card className="gap-2">
      <Label>{t('Traffic Kadao sent you')}</Label>
      <Text className="text-xs text-muted">{t('Last 30 days, compared with the 30 before')}</Text>
      <Box className="flex-row gap-2">
        {stats.map(([label, now, prev]) => (
          <Box key={label} className="flex-1 rounded-2xl bg-cream p-3">
            <Text className="text-xs text-muted">{label}</Text>
            <Text weight="extrabold" className="text-2xl">{now}</Text>
            <Text className="text-xs text-muted">{t('{count} before', { count: prev })}</Text>
          </Box>
        ))}
      </Box>
    </Card>
  );
}

/** G-08: Kadao Trusted status. Drivers and boat operators show their extra papers to an admin, who records them. */
export function TrustedStatusCard() {
  const t = useT();
  const d = useQuery(api.trust.mine, {});
  if (!d || !d.verified) return null;
  const today = manilaToday();
  const accepted = d.rows.filter((r) => r.status === 'approved' && r.expiresOn >= today);
  return (
    <Card className="gap-2">
      <Box className="flex-row items-center justify-between gap-2">
        <Label>{t('Kadao Trusted')}</Label>
        <Badge label={d.trusted ? t('Trusted') : t('{count} of 2', { count: Math.min(accepted.length, 2) })} tone={d.trusted ? 'warning' : 'neutral'} />
      </Box>
      <Text className="text-xs text-muted">{d.trusted ? t('Guests see the gold badge and you come first in lists.') : t('Show Kadao 2 of these papers to get the gold badge and come first in lists:')}</Text>
      {!d.trusted ? d.papers.map((p) => <Text key={p.paper} className="text-sm">• {t(p.label)}</Text>) : null}
      {accepted.map((r) => <Text key={r._id} className="text-sm">{t(r.label)}: {t('Valid until {date}', { date: dayText(r.expiresOn, true) })}</Text>)}
    </Card>
  );
}
