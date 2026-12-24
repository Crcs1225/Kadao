import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import { ChatButton } from '@/features/chat/chat-button';
import { canCloseOrder, canRecordNoShow, canStartCooking, clockLabel, dayText, mayServeWithoutScan, ownerOrderWords } from '@kadao/core';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useFocusEffect } from 'expo-router';
import { ClipboardList } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Share } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { ChipRow, Badge, Button, Chip, ConfirmDialog, InfoNote, Input, LargeTitleScreen, LoadingState, SectionCard, SummaryRow, Text } from '@/components/ui';
import { pesoExact } from '@/lib/format';
import { manilaToday } from '@/lib/time';

import { useOwnerAction } from './use-owner-action';
import { METHOD_LABEL } from '@/features/restaurants/restaurants-screen';
import { CheckInScanButton } from '@/features/check-in/check-in-scan-button';

const groups = { new: 'New', active: 'In progress', done: 'History' };
const steps = { preparing: 'Start preparing', cooking: 'Start cooking', ready: 'Mark ready', out_for_delivery: 'Send for delivery' };
type Order = FunctionReturnType<typeof api.restaurantOrders.inboxPage>['page'][number];
type Listing = NonNullable<FunctionReturnType<typeof api.restaurants.mine>>;

export function RestaurantOrdersScreen() {
  const [group, setGroup] = useState<keyof typeof groups>('new');
  const page = usePaginatedQuery(api.restaurantOrders.inboxPage, { group }, { initialNumItems: 10 });
  const listing = useQuery(api.restaurants.mine, {});
  const rules = useQuery(api.restaurantOrders.kitchenRules, {});
  const counts = useQuery(api.restaurantOrders.inboxCounts, {});
  const [now, setNow] = useState(Date.now);
  // Waiting times tick only while the tab is open.
  useFocusEffect(useCallback(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []));

  return (
    <LargeTitleScreen title="Orders" sticky={
      <ChipRow>
        <Chip label={counts?.new ? 'New (' + Math.min(counts.new, 99) + (counts.new > 99 ? '+)' : ')') : 'New'} selected={group === 'new'} onPress={() => setGroup('new')} />
        <Chip label={groups.active} selected={group === 'active'} onPress={() => setGroup('active')} />
        <Chip label={groups.done} selected={group === 'done'} onPress={() => setGroup('done')} />
      </ChipRow>
    }>
      <Box className="gap-4 px-6">
        <CheckInScanButton />
        {rules === null ? <InfoNote>Cooking and completion controls will be available after Kadao completes booking setup.</InfoNote> : null}
        {page.status === 'LoadingFirstPage' ? <LoadingState /> : null}
        {page.status === 'Exhausted' && page.results.length === 0 ? <InfoNote>No orders in this group.</InfoNote> : null}
        {page.results.map((order) => <OrderCard key={order._id} order={order} riders={listing?.riders ?? []} rules={rules} now={now} />)}
        {page.status === 'CanLoadMore' || page.status === 'LoadingMore' ? (
          <Button title="Show more orders" variant="outline" loading={page.status === 'LoadingMore'} onPress={() => page.loadMore(10)} />
        ) : null}
      </Box>
    </LargeTitleScreen>
  );
}

function OrderCard({ order, riders, rules, now }: {
  order: Order;
  now: number;
  riders: Listing['riders'];
  rules: FunctionReturnType<typeof api.restaurantOrders.kitchenRules> | undefined;
}) {
  const respond = useMutation(api.restaurantOrders.respond);
  const money = useMoneyConfirmation();
  const advance = useMutation(api.restaurantOrders.advance);
  const complete = useMutation(api.restaurantOrders.complete);
  const { busy, error, run } = useOwnerAction();
  const [declining, setDeclining] = useState(false);
  const [confirmNoShow, setConfirmNoShow] = useState(false);
  const [reason, setReason] = useState('');
  const [riderId, setRiderId] = useState<Listing['riders'][number]['_id']>();
  const activeRiders = riders.filter((rider) => rider.active);
  const site = process.env.EXPO_PUBLIC_WEB_URL;
  const visit = Date.parse(order.date + 'T' + order.time + ':00+08:00');
  const canCook = rules && canStartCooking(visit, now, rules.cookWindowMinutes * 60_000);
  const canNoShow = rules && canRecordNoShow(visit, now, rules.noShowGraceMinutes * 60_000);
  const dispatch = order.next === 'out_for_delivery';
  const nextLabel = order.next && steps[order.next as keyof typeof steps];

  return (
    <SectionCard Icon={ClipboardList} title={order.code} right={<Badge label={ownerOrderWords(order).label} tone={ownerOrderWords(order).tone} />}>
      <Text weight="bold">{order.guestFirstName} · {dayText(order.date)} at {clockLabel(order.time)}</Text>
      <Text className="text-sm text-muted">{METHOD_LABEL[order.fulfillment]}{order.deliveryAddress ? ' · ' + order.deliveryAddress : ''}</Text>
      {order.items.map((item, index) => <SummaryRow key={index} label={item.qty + ' × ' + item.name} value={pesoExact(item.price * item.qty)} />)}
      {/* Without Kadao's fee, which the customer pays on top: the same amount as on the website. */}
      <SummaryRow strong label="For you" value={pesoExact(order.quote.itemsTotal + order.quote.deliveryFee)} />
      <ChatButton thread={{ kind: 'order', id: order._id }} label="Message customer" />
      {order.note ? <InfoNote>{order.note}</InfoNote> : null}
      {order.declineReason ? <Text className="text-sm text-muted">{order.declineReason}</Text> : null}
      {error ? <InfoNote tone="error">{error}</InfoNote> : null}
      {order.status === 'requested' ? (
        declining ? (
          <>
            <Input accessibilityLabel="Reason for declining" placeholder="Reason for declining" value={reason} onChangeText={setReason} maxLength={300} />
            <Button title="Decline and refund" loading={busy === 'decline'} disabled={reason.trim().length < 3} onPress={() => money.confirm({
              title: 'Decline and refund this order?',
              message: `Kadao will return the original ${pesoExact(order.quote.total)} payment to the customer through their original payment method and Kadao credit, as applicable.`,
              confirmLabel: 'Decline and refund',
            }, () => { void run('decline', () => respond({ orderId: order._id, accept: false, reason })); })} />
            <Button title="Back to order" variant="ghost" disabled={busy !== null} onPress={() => setDeclining(false)} />
          </>
        ) : (
          <Box className="flex-row gap-2">
            <Button title="Decline" variant="outline" className="flex-1" disabled={busy !== null} onPress={() => setDeclining(true)} />
            <Button title="Accept" className="flex-1" loading={busy === 'accept'} onPress={() => void run('accept', () => respond({ orderId: order._id, accept: true }))} />
          </Box>
        )
      ) : null}
      {dispatch ? (
        <>
          <Text weight="bold">Delivery rider</Text>
          {activeRiders.length ? <Box className="flex-row flex-wrap gap-2">
            {activeRiders.map((rider) => <Chip key={rider._id} label={rider.name} selected={riderId === rider._id} onPress={() => setRiderId(rider._id)} />)}
          </Box> : <InfoNote>Add an active rider in the web console.</InfoNote>}
        </>
      ) : null}
      {nextLabel ? (
        <Button title={nextLabel} loading={busy === 'advance'} disabled={!rules || busy !== null || (order.next === 'cooking' && !canCook) || (dispatch && !activeRiders.some((rider) => rider._id === riderId))}
          onPress={() => void run('advance', () => advance({ orderId: order._id, ...(dispatch ? { riderId } : {}) }))} />
      ) : null}
      {order.next === 'cooking' && rules && !canCook ? <Text className="text-xs text-muted">Cooking can start {rules.cookWindowMinutes} minutes before the scheduled time.</Text> : null}
      {order.riderToken && site ? (
        <Button title="Share rider link" variant="outline" onPress={() => void run('share', () => Share.share({ message: site.replace(/\/$/, '') + '/rider/' + order.riderToken }))} />
      ) : null}
      {order.status === 'ready' && !mayServeWithoutScan({ fulfillment: order.fulfillment, date: order.date, checkedIn: order.checkedInAt !== null }, manilaToday()) ? (
        <Text weight="semibold" className="text-sm text-primary">Ready · scan the customer&apos;s QR to hand it over</Text>
      ) : canCloseOrder(order.status, 'served', order.fulfillment) ? (
        <Button title={order.fulfillment === 'delivery' ? 'Mark delivered' : order.fulfillment === 'pickup' ? 'Mark collected' : 'Mark served'} loading={busy === 'served'} disabled={!rules || busy !== null}
          onPress={() => money.confirm({
            title: 'Complete this order?',
            message: `Kadao will release the restaurant’s share of the ${pesoExact(order.quote.total)} order payment.`,
            confirmLabel: 'Complete order',
          }, () => { void run('served', () => complete({ orderId: order._id, outcome: 'served' })); })} />
      ) : null}
      {order.checkedInAt === null && canCloseOrder(order.status, 'no_show', order.fulfillment) ? (
        <Button title="Mark no-show" variant="outline" loading={busy === 'no_show'} disabled={busy !== null || !canNoShow}
          onPress={() => setConfirmNoShow(true)} />
      ) : null}
      <ConfirmDialog open={confirmNoShow} title="Mark order as a no-show?" message="Kadao releases the restaurant’s share. The customer does not receive a refund." confirmLabel="Mark no-show" tone="danger"
        loading={busy === 'no_show'} onClose={() => setConfirmNoShow(false)}
        onConfirm={() => void run('no_show', () => complete({ orderId: order._id, outcome: 'no_show' })).then(() => setConfirmNoShow(false))} />
      {money.dialog}
    </SectionCard>
  );
}
