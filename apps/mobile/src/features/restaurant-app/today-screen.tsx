import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { Banknote, CalendarDays, Check, ClipboardList, ListChecks } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, InfoNote, LargeTitleScreen, LoadingState, SectionCard, StatHero, SummaryRow, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

export function RestaurantTodayScreen() {
  const dashboard = useQuery(api.businessDashboard.restaurant, { today: manilaToday() });
  return (
    <LargeTitleScreen title="Today" subtitle={dashboard?.restaurant.name}>
      <Box className="gap-4 px-6 pt-2">
        {dashboard === undefined ? <LoadingState /> : dashboard === null ? (
          <InfoNote>Set up your restaurant in the web console from Account to start receiving orders.</InfoNote>
        ) : (
          <>
            <StatHero label="Orders served today" value={String(dashboard.counts.servedToday)} Icon={ClipboardList} stats={[
              { label: 'In kitchen', value: String(dashboard.counts.inKitchen) },
              { label: 'Ready or on the way', value: String(dashboard.counts.readyOrOut) },
            ]} />
            <SectionCard Icon={ClipboardList} title="Orders awaiting a reply" right={<Badge label={String(dashboard.counts.needsReply)} />}>
              {dashboard.needsReply.length === 0 ? <Text className="text-muted">You are caught up.</Text> : null}
              {dashboard.needsReply.map((order) => (
                <SummaryRow key={order._id} label={order.guestFirstName + ' · ' + order.code} value={pesoExact(order.total)} />
              ))}
              <Button title="Open orders" variant="outline" onPress={() => router.navigate('/restaurant/orders')} />
            </SectionCard>
            <SectionCard Icon={CalendarDays} title="Event inquiries" right={<Badge label={String(dashboard.counts.eventInquiries)} />}>
              <Button title="Open events" variant="outline" onPress={() => router.navigate('/restaurant/events')} />
            </SectionCard>
            <SectionCard Icon={Banknote} title="Payments">
              <SummaryRow label="Released" value={pesoExact(dashboard.takings.released)} />
              <SummaryRow label="Held" value={pesoExact(dashboard.takings.held)} />
              <SummaryRow label="Refunded" value={pesoExact(dashboard.takings.refunds)} />
            </SectionCard>
            {dashboard.setup.some((step) => !step.done) ? (
              <SectionCard Icon={ListChecks} title="Listing setup">
                {dashboard.setup.map((step) => (
                  <Box key={step.key} className="flex-row items-center gap-2">
                    {step.done ? <Check size={16} /> : null}
                    <Text className={step.done ? 'text-muted' : undefined}>{step.label}</Text>
                  </Box>
                ))}
              </SectionCard>
            ) : null}
          </>
        )}
      </Box>
    </LargeTitleScreen>
  );
}
