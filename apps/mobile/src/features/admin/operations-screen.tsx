import { api } from '@kadao/backend/api';
import { useSubmit } from '@kadao/ui/use-submit';
import { useMutation, useQuery } from 'convex/react';
import { Activity, Settings, SlidersHorizontal } from 'lucide-react-native';
import { useState } from 'react';

import { Badge, ConfirmDialog, ErrorText, InfoNote, LoadingState, SectionCard, Text } from '@/components/ui';
import { Divider, HStack, Switch, VStack } from '@/components/ui/gluestack';
import { errorMessage } from '@/lib/format';
import { useTenant } from '@/lib/session';

import { AdminPage, AdminWebButton } from './admin-page';

const SERVICE_NAMES = { rides: 'Rides', tours: 'Tours', stays: 'Stays', restaurants: 'Restaurants', guides: 'Guides' } as const;
type Service = keyof typeof SERVICE_NAMES;
const HEALTH = {
  ready: { label: 'Ready', tone: 'success' },
  setup: { label: 'Needs setup', tone: 'warning' },
  failed: { label: 'Failed', tone: 'danger' },
  paused: { label: 'Paused', tone: 'neutral' },
  blocked: { label: 'Blocked', tone: 'danger' },
  unknown: { label: 'Unverified', tone: 'neutral' },
} as const;

export function AdminOperationsScreen() {
  const { tenantSlug, onDate, profile } = useTenant();
  const superAdmin = profile?.activeRole === 'super_admin';
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const health = useQuery(api.admin.platformHealth, superAdmin ? { onDate } : 'skip');
  const fees = useQuery(api.fees.adminSummary, {});
  const switchService = useMutation(api.admin.setServiceAvailability);
  const action = useSubmit(errorMessage);
  const [change, setChange] = useState<{ service: Service; enabled: boolean }>();

  async function apply() {
    if (!change || !superAdmin || !launch) return;
    if (launch.services[change.service] !== change.enabled) await action.run('service', () => switchService(change));
    setChange(undefined);
  }

  return (
    <AdminPage title="Operations">
      <SectionCard Icon={Settings} title="Booking readiness">
        {launch ? (
          <>
            <ReadinessRow label="Town setup" ready={launch.tenantReady} />
            <ReadinessRow label="Operating settings" ready={launch.settingsReady} />
            <ReadinessRow label="Published ride rates" ready={launch.faresReady} />
            {fees?.pendingVersion != null ? <InfoNote tone="warning">Fee schedule {fees.pendingVersion} is awaiting review.</InfoNote> : null}
          </>
        ) : <LoadingState label="Loading setup status..." />}
      </SectionCard>

      <SectionCard Icon={SlidersHorizontal} title="Service availability">
        {launch ? (Object.keys(SERVICE_NAMES) as Service[]).map((service, index) => {
          const enabled = launch.services[service];
          return (
            <VStack key={service} className="gap-3">
              {index > 0 ? <Divider /> : null}
              <HStack className="items-center justify-between gap-3">
                <VStack className="min-w-0 flex-1 gap-1">
                  <Text weight="bold">{SERVICE_NAMES[service]}</Text>
                  <Text className="text-xs text-muted">{enabled ? 'Enabled' : 'Paused'}</Text>
                </VStack>
                {superAdmin ? <Switch accessibilityLabel={SERVICE_NAMES[service] + ' availability'} value={enabled}
                  disabled={action.pending || !launch.tenantReady}
                  onValueChange={(next) => { action.setError(null); setChange({ service, enabled: next }); }} />
                  : <Badge label={enabled ? 'Enabled' : 'Paused'} tone={enabled ? 'success' : 'neutral'} />}
              </HStack>
            </VStack>
          );
        }) : <LoadingState label="Loading services..." />}
        <ErrorText>{action.error}</ErrorText>
      </SectionCard>

      {superAdmin ? (
        <SectionCard Icon={Activity} title="Platform health">
          {health ? health.checks.map((check, index) => (
            <VStack key={check.id} className="gap-2">
              {index > 0 ? <Divider /> : null}
              <HStack className="flex-wrap items-center justify-between gap-2">
                <Text weight="bold" className="flex-1">{check.label}</Text>
                <Badge {...HEALTH[check.status]} />
              </HStack>
              <Text className="text-sm text-muted">{check.detail}</Text>
            </VStack>
          )) : <LoadingState label="Checking platform health..." />}
        </SectionCard>
      ) : null}
      <AdminWebButton path="/admin/settings" title="Open operating settings" />
      <AdminWebButton path="/admin/fees" title="Open fee schedules" />
      {superAdmin ? (
        <>
          <AdminWebButton path="/admin/rates" title="Manage ride rates" />
          <AdminWebButton path="/admin/activity" title="Open the audit log" />
        </>
      ) : null}
      <ConfirmDialog open={!!change} title={change ? (change.enabled ? 'Enable ' : 'Pause ') + SERVICE_NAMES[change.service].toLowerCase() + '?' : ''}
        message="This changes availability for your town. Existing reservations remain in their current state."
        confirmLabel={change?.enabled ? 'Enable service' : 'Pause service'} tone={change?.enabled ? 'primary' : 'danger'} loading={action.pending}
        onClose={() => { if (!action.pending) setChange(undefined); }} onConfirm={() => void apply()} />
    </AdminPage>
  );
}

function ReadinessRow({ label, ready }: { label: string; ready: boolean }) {
  return (
    <HStack className="items-center justify-between gap-3">
      <Text className="flex-1 text-sm">{label}</Text>
      <Badge label={ready ? 'Ready' : 'Needs setup'} tone={ready ? 'success' : 'warning'} />
    </HStack>
  );
}
