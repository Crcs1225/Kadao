import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { AlertTriangle, CalendarDays, ClipboardList, UserCheck, Wallet } from 'lucide-react-native';

import { InfoNote, LoadingState, SectionCard, Text } from '@/components/ui';
import { Card, HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { useTenant } from '@/lib/session';

import { AdminPage } from './admin-page';
import { DailyChart } from './daily-chart';

const count = new Intl.NumberFormat('en-PH');
const bookingLabel = (value: number) => count.format(value) + (value === 1 ? ' booking' : ' bookings');
const queueCount = (value: number) => value > 100 ? '100+' : count.format(value);

export function AdminOverviewScreen() {
  const { tenantSlug, onDate, profile } = useTenant();
  const overview = useQuery(api.adminAnalytics.mobileOverview, { onDate });
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  const roleName = profile?.activeRole === 'super_admin' ? 'Super Admin' : 'Admin';

  return (
    <AdminPage title="Overview">
      <VStack className="gap-1 pb-1">
        <Text weight="extrabold" className="text-2xl">{roleName} dashboard</Text>
        <Text className="text-sm text-muted">{profile?.name}</Text>
      </VStack>
      {launch && (!launch.settingsReady || !launch.faresReady) ? (
        <InfoNote tone="warning">Booking setup is incomplete. Check Operations for the missing items.</InfoNote>
      ) : null}
      {!overview ? <LoadingState label="Loading overview..." /> : (
        <>
          {overview.queue.sos > 0 ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Review unacknowledged SOS alerts"
              onPress={() => router.navigate({ pathname: '/admin/reviews', params: { queue: 'sos' } })}>
              <Card className="gap-2 border-danger/20 bg-danger-soft">
                <HStack className="items-center gap-2">
                  <Icon as={AlertTriangle} className="text-danger" />
                  <Text weight="bold" className="flex-1 text-danger">{queueCount(overview.queue.sos)} unacknowledged SOS alerts</Text>
                </HStack>
              </Card>
            </Pressable>
          ) : null}
          <SectionCard Icon={CalendarDays} title="Ride and tour bookings" hint="Last 7 days">
            <DailyChart points={overview.trend.map((day) => ({ date: day.date, value: day.count }))}
              formatValue={bookingLabel} empty="No ride or tour bookings in this period." />
            {overview.limited ? <Text className="text-xs text-muted">Chart shows the 500 most recent bookings in this period.</Text> : null}
          </SectionCard>
          <HStack className="flex-wrap gap-3">
            {[
              { name: 'Driver applications', value: overview.queue.drivers, icon: UserCheck, queue: 'drivers' },
              { name: 'Open reports', value: overview.queue.reports, icon: AlertTriangle, queue: 'reports' },
              { name: 'Account requests', value: overview.queue.requests, icon: ClipboardList, queue: 'requests' },
              { name: 'QR payments to review', value: overview.queue.payments, icon: Wallet, queue: 'payments' },
            ].map((item) => (
              <Pressable key={item.queue} accessibilityRole="button" className="min-w-[44%] flex-1"
                accessibilityLabel={queueCount(item.value) + ' ' + item.name}
                onPress={() => item.queue === 'payments' ? router.navigate('/admin/payments') : router.navigate({ pathname: '/admin/reviews', params: { queue: item.queue } })}>
                <Card size="sm" className="min-h-28 gap-2">
                  <Icon as={item.icon} size="md" className="text-primary" />
                  <Text weight="extrabold" className="text-xl">{queueCount(item.value)}</Text>
                  <Text className="text-xs text-muted">{item.name}</Text>
                </Card>
              </Pressable>
            ))}
          </HStack>
        </>
      )}
    </AdminPage>
  );
}
