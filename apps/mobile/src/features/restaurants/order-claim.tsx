import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { CLAIM_REASON_LABEL, CLAIM_REASONS, MAX_CLAIM_PHOTOS, parsePesos, type ClaimReason } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Button, Card, Chip, Input, Label, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';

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
  const file = useMutation(api.restaurantClaims.file);
  const uploadUrl = useMutation(api.restaurantClaims.generateUploadUrl);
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
        const blob = await (await fetch(p.uri)).blob();
        if (blob.size > 5 * 1024 * 1024) throw new Error('Choose photos under 5 MB.');
        const res = await fetch(await uploadUrl({}), { method: 'POST', headers: { 'Content-Type': p.mimeType }, body: blob });
        if (!res.ok) throw new Error('A photo could not be uploaded. Try again.');
        ids.push(((await res.json()) as { storageId: Id<'_storage'> }).storageId);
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
      <View className="flex-row flex-wrap gap-2">
        {CLAIM_REASONS.map((r) => <Chip key={r} label={CLAIM_REASON_LABEL[r]} selected={reason === r} onPress={() => setReason(r)} />)}
      </View>
      <Input placeholder={`Amount to get back, up to ${pesoExact(itemsTotal)}`} keyboardType="decimal-pad" value={amount} onChangeText={setAmount} accessibilityLabel="Amount to get back" />
      <Input placeholder="What happened?" value={details} onChangeText={setDetails} maxLength={1000} multiline accessibilityLabel="What happened" />
      <View className="flex-row flex-wrap gap-2">
        {photos.map((p, i) => (
          <View key={p.uri}>
            <Image source={{ uri: p.uri }} style={{ width: 72, height: 72, borderRadius: 12 }} contentFit="cover" />
            <Pressable accessibilityLabel={`Remove photo ${i + 1}`} onPress={() => setPhotos(photos.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 h-7 w-7 items-center justify-center rounded-full bg-ink">
              <X size={14} color={colors.white} />
            </Pressable>
          </View>
        ))}
      </View>
      {photos.length < MAX_CLAIM_PHOTOS ? <Button title="Add photos (receipt, dish)" variant="outline" icon={<ImagePlus size={18} color={colors.ink} />} onPress={() => void pick()} /> : null}
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      <Button title="Send to the restaurant" loading={busy} disabled={!valid} onPress={() => void send()} />
      <Button title="Cancel" variant="ghost" disabled={busy} onPress={() => setOpen(false)} />
    </Card>
  );
}

type Claim = NonNullable<NonNullable<ReturnType<typeof useQuery<typeof api.restaurantClaims.forOrder>>>['claim']>;

function ClaimStatus({ claim: c, now }: { claim: Claim; now: number }) {
  const confirm = useMutation(api.restaurantClaims.confirmInPerson);
  const escalate = useMutation(api.restaurantClaims.escalate);
  const [note, setNote] = useState('');
  const [escalating, setEscalating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = STATUS[c.status]!;
  const canEscalate = c.status === 'declined' || c.status === 'in_person' || (c.status === 'open' && now >= c.answerBy);
  const act = (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    fn().catch((e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  };

  return (
    <Card className="gap-3">
      <View className="flex-row items-center justify-between gap-2">
        <Label>Your refund claim</Label>
        <Badge label={s.label} tone={s.tone} />
      </View>
      <Text className="text-sm">{`${c.reasonLabel} · ${pesoExact(c.amount)} · ${c.details}`}</Text>
      {c.status === 'open' ? <Text className="text-xs text-muted">{now < c.answerBy ? `The restaurant answers by ${when(c.answerBy)}.` : 'The restaurant did not answer in time. You can ask Kadao to decide.'}</Text> : null}
      {c.answer ? (
        <View className="gap-1 rounded-xl bg-cream p-3">
          <Text weight="semibold" className="text-sm">{`${c.restaurant.name}: ${c.answer.kind === 'refund' ? `refunded ${pesoExact(c.answer.amount ?? c.amount)}` : c.answer.kind === 'in_person' ? 'says it refunded you in person' : 'declined'}`}</Text>
          {c.answer.note ? <Text className="text-sm">{c.answer.note}</Text> : null}
        </View>
      ) : null}
      {c.refunded ? <Text weight="semibold" className="text-sm text-success">{`${pesoExact(c.refunded.amount)} goes back to your ${c.paidWith ?? 'payment method'}.`}</Text> : null}
      {c.decision ? <Text className="text-sm">{`Kadao's decision: ${c.decision.note}`}</Text> : null}
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
      {c.status === 'in_person' ? <Button title="Yes, I got the money back" loading={busy} onPress={() => act(() => confirm({ claimId: c._id }))} /> : null}
      {canEscalate ? (escalating ? (
        <View className="gap-2">
          <Input placeholder="Tell Kadao what happened" value={note} onChangeText={setNote} maxLength={1000} multiline accessibilityLabel="Note for Kadao" />
          <Button title="Ask Kadao to decide" loading={busy} disabled={note.trim().length < 5} onPress={() => act(() => escalate({ claimId: c._id, note }))} />
          <Button title="Cancel" variant="ghost" onPress={() => setEscalating(false)} />
        </View>
      ) : (
        <Button title={c.status === 'in_person' ? 'I did not get it back' : 'Ask Kadao to decide'} variant="outline" onPress={() => setEscalating(true)} />
      )) : null}
    </Card>
  );
}
