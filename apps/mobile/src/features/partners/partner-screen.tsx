import { api } from '@kadao/backend/api';
import { PARTNER_FORMS } from '@kadao/core';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Box } from '@/components/ui/gluestack';

import { Badge, Card, Header, IconTile, Loading, Screen, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';

import { KIND_LOOK } from './partner-kinds';

const STATUS = {
  submitted: { label: 'Being checked', tone: 'warning' },
  approved: { label: 'Approved', tone: 'success' },
  rejected: { label: 'Not approved', tone: 'danger' },
} as const;

/** Work with Kadao: what someone can apply to be, and how their applications are doing. */
export function PartnerScreen() {
  const t = useT();
  const mine = useQuery(api.partners.mine, {});
  return (
    <Screen header={<Header title={t('Work with Kadao')} />}>
      <Box className="gap-4 px-6">
        <Text className="text-sm text-muted">{t('Earn with visitors in Bolinao. Fill in one form; Kadao checks your papers and tells you here.')}</Text>
        {!mine ? <Loading /> : mine.kinds.map(({ kind, partner, application }) => {
          const form = PARTNER_FORMS[kind];
          const status = partner ? STATUS.approved : application && application.status !== 'withdrawn' && application.status !== 'approved' ? STATUS[application.status] : null;
          return (
            <Card key={kind} onPress={partner ? undefined : () => router.push({ pathname: '/partner/[kind]', params: { kind } })} className="flex-row gap-4">
              <IconTile Icon={KIND_LOOK[kind].Icon} tone={KIND_LOOK[kind].tone} size={56} />
              <Box className="flex-1 gap-1">
                <Text weight="bold" className="text-base">{t(form.title)}</Text>
                <Text className="text-sm text-muted">{t(form.intro)}</Text>
                {status ? <Box className="mt-1 flex-row"><Badge label={t(status.label)} tone={status.tone} /></Box>
                  : <Text weight="bold" className="mt-1 text-sm text-primary">{t('Apply')}</Text>}
              </Box>
            </Card>
          );
        })}
        <Text className="text-center text-xs text-muted">{t('More ways to work with Kadao are coming soon.')}</Text>
      </Box>
    </Screen>
  );
}
