import { api } from '@kadao/backend/api';
import { useSubmit } from '@kadao/ui/use-submit';
import { useMutation, usePaginatedQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, ClipboardList, Phone, Shield, UserCheck } from 'lucide-react-native';
import { useState } from 'react';
import { Linking } from 'react-native';

import { Badge, Button, Chip, ConfirmDialog, ErrorText, Input, PhotoViewer, SectionCard, Text } from '@/components/ui';
import { Box, HStack, Icon, Switch, VStack } from '@/components/ui/gluestack';
import { errorMessage, shortDateTime } from '@/lib/format';

import { AdminPage, AdminWebButton, QueueList } from './admin-page';

const QUEUES = [
  { id: 'sos', label: 'SOS' },
  { id: 'reports', label: 'Reports' },
  { id: 'drivers', label: 'Drivers' },
  { id: 'requests', label: 'Accounts' },
] as const;

export function AdminReviewsScreen() {
  const { queue } = useLocalSearchParams<{ queue?: string }>();
  const active = QUEUES.find((item) => item.id === queue)?.id ?? 'sos';
  return (
    <AdminPage title="Review queue">
      <HStack className="flex-wrap gap-2">
        {QUEUES.map((item) => <Chip key={item.id} label={item.label} selected={active === item.id} onPress={() => router.setParams({ queue: item.id })} />)}
      </HStack>
      {active === 'sos' ? <SosQueue /> : null}
      {active === 'reports' ? <ReportsQueue /> : null}
      {active === 'drivers' ? <DriversQueue /> : null}
      {active === 'requests' ? <RequestsQueue /> : null}
    </AdminPage>
  );
}

function SosQueue() {
  const entries = usePaginatedQuery(api.adminReports.activeSosPage, {}, { initialNumItems: 10 });
  const acknowledge = useMutation(api.adminReports.acknowledgeSos);
  const [selected, setSelected] = useState<(typeof entries.results)[number]>();
  const action = useSubmit(errorMessage);

  async function confirm() {
    if (!selected) return;
    await action.run('acknowledge', () => acknowledge({ id: selected.id }));
    setSelected(undefined);
  }

  async function call(phone: string) {
    await action.run('call', () => Linking.openURL('tel:' + phone.replace(/[^+\d]/g, '')));
  }

  return (
    <>
      <QueueList status={entries.status} count={entries.results.length} empty="No unacknowledged SOS alerts." loadMore={() => entries.loadMore(10)}>
      {entries.results.map((entry) => (
        <SectionCard key={entry.id} Icon={AlertTriangle} title={entry.name} tone="danger" right={<Badge label="SOS" tone="danger" />}>
          <Text className="text-sm text-muted">{shortDateTime(entry.pressedAt ?? entry.time)}</Text>
          {entry.lat != null && entry.lng != null ? (
            <Text selectable className="text-sm">Coordinates {entry.lat.toFixed(5)}, {entry.lng.toFixed(5)}</Text>
          ) : <Text className="text-sm text-muted">Location not shared.</Text>}
          {entry.emergencyContact ? <Text className="text-sm">Emergency contact: {entry.emergencyContact.name}</Text> : null}
          {entry.phone ? <Button title="Call person" variant="outline" disabled={action.pending}
            icon={<Icon as={Phone} size="sm" />} onPress={() => void call(entry.phone!)} /> : null}
          {entry.emergencyContact?.phone ? <Button title="Call emergency contact" variant="outline" disabled={action.pending}
            onPress={() => void call(entry.emergencyContact!.phone)} /> : null}
          <Button title="Acknowledge SOS" variant="outline" disabled={action.pending} onPress={() => {
            action.setError(null);
            setSelected(entry);
          }} />
        </SectionCard>
      ))}
      </QueueList>
      <ErrorText>{action.error}</ErrorText>
      <ConfirmDialog open={!!selected} title="Acknowledge this SOS?" message="The alert will leave the unacknowledged list. Continue following your incident response procedure."
        confirmLabel="Acknowledge" loading={action.pending}
        onClose={() => { if (!action.pending) setSelected(undefined); }} onConfirm={() => void confirm()} />
    </>
  );
}

type Report = FunctionReturnType<typeof api.adminReports.reportPage>['page'][number];

function ReportsQueue() {
  const reports = usePaginatedQuery(api.adminReports.reportPage, { status: 'open' }, { initialNumItems: 10 });
  return (
    <QueueList count={reports.results.length} status={reports.status} empty="No open reports."
      loadMore={() => reports.loadMore(10)}>
      {reports.results.map((report) => <ReportCard key={report._id} report={report} />)}
    </QueueList>
  );
}

function ReportCard({ report }: { report: Report }) {
  const resolve = useMutation(api.adminReports.resolveReport);
  const action = useSubmit(errorMessage);
  const [editing, setEditing] = useState(false);
  const [reply, setReply] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [confirm, setConfirm] = useState(false);

  async function finish() {
    const note = reply.trim();
    await action.run('resolve', () => resolve({ reportId: report._id, confirmed, ...(note ? { reply: note } : {}) }));
    setConfirm(false);
  }

  return (
    <SectionCard Icon={Shield} title={report.categoryLabel}
      right={report.serious ? <Badge label="Urgent" tone="danger" /> : undefined}>
      <Text className="text-xs text-muted">{shortDateTime(report._creationTime)}{report.tripCode ? ' / ' + report.tripCode : ''}</Text>
      {report.driverName ? <Text className="text-sm">Driver: {report.driverName}{report.plate ? ' / ' + report.plate : ''}</Text> : null}
      <Text className="text-sm">{report.text}</Text>
      {report.photoUrls.length ? (
        <PhotoViewer images={report.photoUrls.map((url) => ({ url, alt: 'Incident attachment' }))}>
          <Box className="min-h-11 justify-center rounded-input bg-primary-soft px-4">
            <Text weight="bold" className="text-sm text-primary">View evidence ({report.photoUrls.length})</Text>
          </Box>
        </PhotoViewer>
      ) : null}
      {editing ? (
        <VStack className="gap-3">
          <HStack className="items-center justify-between gap-4">
            <Text className="flex-1 text-sm">The complaint was substantiated</Text>
            <Switch accessibilityLabel="Complaint substantiated" value={confirmed} onValueChange={setConfirmed} disabled={action.pending} />
          </HStack>
          <Input placeholder="Reply to the customer (optional)" accessibilityLabel="Reply to the customer" multiline
            editable={!action.pending} maxLength={1000} value={reply} onChangeText={setReply} />
          <ErrorText>{action.error}</ErrorText>
          <Button title="Resolve report" onPress={() => setConfirm(true)} disabled={action.pending} />
          <Button title="Cancel" variant="ghost" disabled={action.pending} onPress={() => setEditing(false)} />
        </VStack>
      ) : <Button title="Review report" variant="outline" onPress={() => setEditing(true)} />}
      <ConfirmDialog open={confirm} title="Resolve this report?" message="Kadao will notify the person who submitted the report."
        confirmLabel="Resolve report" loading={action.pending}
        onClose={() => { if (!action.pending) setConfirm(false); }} onConfirm={() => void finish()} />
    </SectionCard>
  );
}

function DriversQueue() {
  const drivers = usePaginatedQuery(api.adminDrivers.driverPage, { status: 'pending' }, { initialNumItems: 10 });
  return (
    <>
      <QueueList status={drivers.status} count={drivers.results.length} empty="No driver applications awaiting review."
        loadMore={() => drivers.loadMore(10)}>
        {drivers.results.map((driver) => (
          <SectionCard key={driver._id} Icon={UserCheck} title={driver.name || driver.username}
            right={<Badge label="Pending" tone="primary" />}>
            <Text className="text-sm text-muted">{driver.plate || 'No plate recorded'}</Text>
            <Text className="text-sm">{driver.papers ? 'Expiry dates recorded' : 'Expiry dates missing'}</Text>
          </SectionCard>
        ))}
      </QueueList>
      <AdminWebButton path="/admin/drivers" title="Review driver documents on the web" />
    </>
  );
}

type Request = FunctionReturnType<typeof api.accountRequests.queue>['page'][number];

function RequestsQueue() {
  const requests = usePaginatedQuery(api.accountRequests.queue, {}, { initialNumItems: 10 });
  return (
    <QueueList status={requests.status} count={requests.results.length} empty="No pending account requests."
      loadMore={() => requests.loadMore(10)}>
      {requests.results.map((request) => <RequestCard key={request._id} request={request} />)}
    </QueueList>
  );
}

function RequestCard({ request }: { request: Request }) {
  const [reply, setReply] = useState('');
  const action = useSubmit(errorMessage);
  const resolve = useMutation(api.accountRequests.resolve);
  return (
    <SectionCard Icon={ClipboardList} title={request.topic}>
      <Text className="text-xs text-muted">{request.name} / {shortDateTime(request.submittedAt)}</Text>
      <Text className="text-sm">{request.details}</Text>
      <Input placeholder="Reply to the account holder" accessibilityLabel="Reply to the account holder" multiline maxLength={1000}
        value={reply} onChangeText={setReply} editable={!action.pending} />
      <ErrorText>{action.error}</ErrorText>
      <Button title="Send reply and close" disabled={!reply.trim()} loading={action.pending}
        onPress={() => void action.run('reply', () => resolve({ requestId: request._id, response: reply.trim() }))} />
    </SectionCard>
  );
}
