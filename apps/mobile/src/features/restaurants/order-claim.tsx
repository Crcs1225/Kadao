import { useMoneyConfirmation } from '@/components/money-confirmation';
import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { CLAIM_REASON_LABEL, CLAIM_REASONS, MAX_CLAIM_PHOTOS, parsePesos, type ClaimReason } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useAction, useMutation, useQuery } from 'convex/react';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, Chip, ErrorText, Input, Label, PickedPhoto, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

const when = (at: number) => new Date(at).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const STATUS: Record<string, { label: string; tone: 'warning' | 'success' | 'neutral' | 'primary' }> = {
  open: { label: 'Waiting for the restaurant', tone: 'warning' },
  in_person: { label: 'Refunded in person?', tone: 'primary' },
  declined: { label: 'Declined', tone: 'neutral' },
  escalated: { label: 'Kadao is deciding', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'success' },
  closed: { label: 'Closed', tone: 'neutral' },
};

type Photo = { uri: string; mimeType: string };

function useNow(everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** P2-14: ask for money back on a served order, with photos; then follow the answer. */
export function OrderClaim({ orderId }: { orderId: Id<'restaurantOrders'> }) {
  const data = useQuery(api.restaurantClaims.forOrder, { orderId });
  const now = useNow(60_000);
  if (!data) return null;
  if (data.claim) return <ClaimStatus claim={data.claim} now={now} />;
  if (data.fileUntil === null || now > data.fileUntil) return null;
  return <ClaimForm orderId={orderId} itemsTotal={data.itemsTotal} fileUntil={data.fileUntil} />;
}

function ClaimForm({ orderId, itemsTotal, fileUntil }: { orderId: Id<'restaurantOrders'>; itemsTotal: number; fileUntil: number }) {
  const t = useT();
  const money = useMoneyConfirmation();
  const file = useMutation(api.restaurantClaims.file);
  const uploadMedia = useAction(api.media.upload);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ClaimReason>('missing_item');
  const [amount, setAmount] = useState('');
  const [details, setDetails] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const centavos = parsePesos(amount);
  const valid = centavos !== null && centavos >= 1 && centavos <= itemsTotal && details.trim().length >= 5;

  async function pick() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsMultipleSelection: true, selectionLimit: MAX_CLAIM_PHOTOS - photos.length });
    if (!result.canceled) setPhotos([...photos, ...result.assets.map((a) => ({ uri: a.uri, mimeType: a.mimeType ?? 'image/jpeg' }))].slice(0, MAX_CLAIM_PHOTOS));
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      const ids: Id<'_storage'>[] = [];
      for (const p of photos) {
        const bytes = await (await fetch(p.uri)).arrayBuffer();
        if (bytes.byteLength > 5 * 1024 * 1024) throw new Error('Choose photos under 5 MB.');
        ids.push(await uploadMedia({ purpose: 'restaurant_claim', bytes, mime: p.mimeType }));
      }
      await file({ orderId, reason, amount: centavos!, details, photos: ids });
    } catch (e) {
      setError(e instanceof Error && !('data' in e) ? e.message : errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Card className="gap-2">
        <Text className="text-sm text-muted">{`Something wrong with the order? You can ask for money back until ${when(fileUntil)}.`}</Text>
        <Button title="Ask for a refund" variant="outline" onPress={() => setOpen(true)} />
      </Card>
    );
  }
  return (
    <Card className="gap-3">
      <Label>Ask for a refund</Label>
      <Text className="text-xs text-muted">The restaurant answers first. If it declines or does not answer, you can ask Kadao to decide.</Text>
      <Box className="flex-row flex-wrap gap-2">
        {CLAIM_REASONS.map((r) => <Chip key={r} label={CLAIM_REASON_LABEL[r]} selected={reason === r} onPress={() => setReason(r)} />)}
      </Box>
      <Input placeholder={`Amount to get back, up to ${pesoExact(itemsTotal)}`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} accessibilityLabel="Amount to get back" />
      <Input placeholder="What happened?" value={details} onChangeText={setDetails} maxLength={1000} multiline accessibilityLabel="What happened" />
      <Box className="flex-row flex-wrap gap-2">
        {photos.map((p, i) => (
          <PickedPhoto key={p.uri} uri={p.uri} size={72} label={`Remove photo ${i + 1}`} onRemove={() => setPhotos(photos.filter((_, j) => j !== i))} />
        ))}
      </Box>
      {photos.length < MAX_CLAIM_PHOTOS ? <Button title="Add photos (receipt, dish)" variant="outline" icon={<ImagePlus size={18} color={colors.ink} />} onPress={() => void pick()} /> : null}
      <ErrorText>{error}</ErrorText>
      <Button title={t('Send to the restaurant')} loading={busy} disabled={!valid} onPress={() => {
        if (!valid || centavos === null) return;
        money.confirm({
          title: t('Send refund claim?'),
          message: t('You are asking the restaurant to return {amount}. If approved in Kadao, the refund goes back to how you paid.', { amount: pesoExact(centavos) }),
          confirmLabel: t('Send refund claim'),
        }, () => { void send(); });
      }} />
      {money.dialog}
      <Button title={t('Cancel')} variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
    </Card>
  );
}

type Claim = NonNullable<NonNullable<ReturnType<typeof useQuery<typeof api.restaurantClaims.forOrder>>>['claim']>;

function ClaimStatus({ claim: c, now }: { claim: Claim; now: number }) {
  const t = useT();
  const confirm = useMutation(api.restaurantClaims.confirmInPerson);
  const money = useMoneyConfirmation();
  const escalate = useMutation(api.restaurantClaims.escalate);
  const [note, setNote] = useState('');
  const [escalating, setEscalating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = STATUS[c.status]!;
  const inTime = c.escalateUntil === null || now <= c.escalateUntil;
  const canEscalate = inTime && (c.status === 'declined' || c.status === 'in_person' || (c.status === 'open' && now >= c.answerBy));
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn().catch((e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  };

  return (
    <Card className="gap-3">
      <Box className="flex-row items-center justify-between gap-2">
        <Label>Your refund claim</Label>
        <Badge label={s.label} tone={s.tone} />
      </Box>
      <Text className="text-sm">{`${c.reasonLabel} · ${pesoExact(c.amount)} · ${c.details}`}</Text>
      {c.status === 'open' ? <Text className="text-xs text-muted">{now < c.answerBy ? `The restaurant answers by ${when(c.answerBy)}.` : 'The restaurant did not answer in time. You can ask Kadao to decide.'}</Text> : null}
      {c.answer ? (
        <Box className="gap-1 rounded-xl bg-cream p-3">
          <Text weight="semibold" className="text-sm">{`${c.restaurant.name}: ${c.answer.kind === 'refund' ? `refunded ${pesoExact(c.answer.amount ?? c.amount)}` : c.answer.kind === 'in_person' ? 'says it refunded you in person' : 'declined'}`}</Text>
          {c.answer.note ? <Text className="text-sm">{c.answer.note}</Text> : null}
        </Box>
      ) : null}
      {c.refunded ? <Text weight="semibold" className="text-sm text-success">{`${pesoExact(c.refunded.amount)} goes back to your ${c.paidWith ?? 'payment method'}.`}</Text> : null}
      {c.decision ? <Text className="text-sm">{`Kadao's decision: ${c.decision.note}`}</Text> : null}
      <ErrorText>{error}</ErrorText>
      {c.status === 'in_person' ? <Button title={t('Yes, I got the money back')} loading={busy} onPress={() => money.confirm({
        title: t('Confirm you received the refund?'),
        message: t('Only confirm if {restaurant} already gave you the refund. Confirming closes the claim.', { restaurant: c.restaurant.name }),
        confirmLabel: t('Confirm refund received'),
      }, () => act(() => confirm({ claimId: c._id })))} /> : null}
      {money.dialog}
      {canEscalate ? (escalating ? (
        <Box className="gap-2">
          <Input placeholder="Tell Kadao what happened" value={note} onChangeText={setNote} maxLength={1000} multiline accessibilityLabel="Note for Kadao" />
          <Button title="Ask Kadao to decide" loading={busy} disabled={note.trim().length < 5} onPress={() => act(() => escalate({ claimId: c._id, note }))} />
          <Button title={t('Cancel')} variant="ghost" onPress={() => setEscalating(false)} />
        </Box>
      ) : (
        <Button title={c.status === 'in_person' ? 'I did not get it back' : 'Ask Kadao to decide'} variant="outline" onPress={() => setEscalating(true)} />
      )) : null}
    </Card>
  );
}
