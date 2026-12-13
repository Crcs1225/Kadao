import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useAction, useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { Check, Clock, ImageUp, QrCode, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useMoneyConfirmation } from '@/components/money-confirmation';
import { Button, Card, ErrorText, Input, Label, Text } from '@/components/ui';
import { errorMessage, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';
import { useDemoPayments } from '@/lib/session';
import { pickupTimeLabel } from '@/lib/time';

/** What a QR payment pays for (same shape as the backend's manualPaymentSubject). */
export type QrSubject =
  | { kind: 'booking'; id: Id<'bookings'> }
  | { kind: 'stay'; id: Id<'resortBookings'> }
  | { kind: 'restaurantOrder'; id: Id<'restaurantOrders'> }
  | { kind: 'event'; id: Id<'restaurantEvents'> }
  | { kind: 'guide'; id: Id<'guideBookings'> };

/**
 * How this checkout takes money (same rule as the web PayPanel):
 * - 'qr': Kadao's GCash/Maya QR, confirmed by an admin (wins once the Super Admin set it up);
 * - 'demo': the simulated wallet of the demo deployment;
 * - 'credit': credit covers everything;
 * - 'unavailable': no way to pay online right now;
 * - 'loading'.
 */
export type PayMode = 'qr' | 'demo' | 'credit' | 'unavailable' | 'loading';

/** Call before any early return; then payMode(options, dueNow) once the amount is known. */
export function usePayOptions() {
  const accounts = useQuery(api.manualPayments.options, {});
  const demo = useDemoPayments();
  return { accounts, demo };
}

export function payMode({ accounts, demo }: ReturnType<typeof usePayOptions>, dueNow: number): PayMode {
  if (dueNow <= 0) return 'credit';
  if (accounts === undefined) return 'loading';
  if (accounts.length > 0) return 'qr';
  return demo ? 'demo' : 'unavailable';
}

const MAX_PROOF = 5 * 1024 * 1024;

/**
 * Pay by QR (decided 2026-12-07, until a gateway is connected): scan Kadao's GCash or Maya QR, pay the
 * amount shown, then send the wallet's reference number. An admin confirms it; the screen updates by itself.
 */
export function QrPay({ subject, amount }: { subject: QrSubject; amount: number }) {
  const accounts = useQuery(api.manualPayments.options, {});
  const latest = useQuery(api.manualPayments.forSubject, { subject });
  const [method, setMethod] = useState<'gcash' | 'maya' | null>(null);
  const [review, setReview] = useState<{ id: string; key: string }>();

  if (!accounts || accounts.length === 0 || latest === undefined) return null;
  if (latest?.status === 'submitted') {
    return (
      <Card className="gap-2 border border-warning bg-warning-soft">
        <View className="flex-row items-center gap-2">
          <Clock size={18} color={colors.warning} />
          <Text weight="bold" className="flex-1">Waiting for Kadao to confirm your payment</Text>
        </View>
        <Text className="text-sm">
          {pesoExact(latest.amount)} by {latest.method === 'gcash' ? 'GCash' : 'Maya'}, reference {latest.reference}, sent {pickupTimeLabel(latest.submittedAt)}.
        </Text>
        <Text className="text-xs text-muted">We check the wallet and confirm, usually within minutes during the day. Your booking is held while we check. This screen updates by itself.</Text>
      </Card>
    );
  }

  const account = accounts.find((a) => a.method === method) ?? accounts[0]!;
  // Changing the transaction, amount or recipient invalidates the open prompt and its draft.
  const reviewKey = JSON.stringify([subject.kind, subject.id, amount, account.method, account.version]);
  return (
    <QrPaymentForm key={reviewKey} subject={subject} amount={amount} accounts={accounts} account={account}
      latest={latest} detailsChanged={review?.id === subject.id && review.key !== reviewKey}
      onReviewed={() => setReview({ id: subject.id, key: reviewKey })}
      onMethodChange={(next) => { setReview(undefined); setMethod(next); }} />
  );
}

type QrAccount = FunctionReturnType<typeof api.manualPayments.options>[number];

function QrPaymentForm({ subject, amount, accounts, account, latest, detailsChanged, onReviewed, onMethodChange }: {
  subject: QrSubject;
  amount: number;
  accounts: QrAccount[];
  account: QrAccount;
  latest: FunctionReturnType<typeof api.manualPayments.forSubject>;
  detailsChanged: boolean;
  onReviewed: () => void;
  onMethodChange: (method: QrAccount['method']) => void;
}) {
  const t = useT();
  const confirmation = useMoneyConfirmation();
  const [reviewed, setReviewed] = useState(false);
  const submit = useMutation(api.manualPayments.submit);
  const uploadMedia = useAction(api.media.upload);
  const [reference, setReference] = useState('');
  const [proof, setProof] = useState<{ uri: string; mime: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const recipient = t('Send {amount} to {name} ({number}) through {method}.', {
    amount: pesoExact(amount), name: account.accountName, number: account.accountNumber, method: account.name,
  });

  async function pickProof() {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7 });
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;
    if (asset.fileSize && asset.fileSize > MAX_PROOF) return setError('Choose a screenshot under 5 MB.');
    setError(null);
    setProof({ uri: asset.uri, mime: asset.mimeType ?? 'image/jpeg' });
  }

  async function send() {
    if (sending) return;
    setError(null);
    setSending(true);
    try {
      let proofId: Id<'_storage'> | undefined;
      if (proof) {
        const bytes = await (await fetch(proof.uri)).arrayBuffer();
        if (bytes.byteLength > MAX_PROOF) throw new Error('Choose a screenshot under 5 MB.');
        proofId = await uploadMedia({ purpose: 'payment_proof', bytes, mime: proof.mime });
      }
      await submit({
        subject, method: account.method, reference, ...(proofId ? { proofId } : {}),
        expected: { amount, accountVersion: account.version },
      });
      setReference('');
      setProof(null);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <View className="gap-4">
      {latest?.status === 'returned' ? (
        <Card className="gap-1 border border-warning bg-warning-soft">
          <Text weight="bold">Your last payment is being sent back</Text>
          {latest.reason ? <Text className="text-sm">{latest.reason}</Text> : null}
          <Text className="text-xs text-muted">We tell you when the {pesoExact(latest.amount)} is sent. See it in your Wallet. You can pay again here.</Text>
        </Card>
      ) : null}
      {latest?.status === 'rejected' ? (
        <Card className="gap-1 border border-danger bg-danger-soft">
          <View className="flex-row items-center gap-2">
            <XCircle size={18} color={colors.danger} />
            <Text weight="bold" className="flex-1 text-danger">Your last payment was not confirmed</Text>
          </View>
          {latest.reason ? <Text className="text-sm">{latest.reason}</Text> : null}
          <Text className="text-xs text-muted">Check the reference number and send it again. If money left your wallet, contact Kadao with a screenshot.</Text>
        </Card>
      ) : null}

      {accounts.length > 1 ? (
        <View className="gap-2">
          <Label>Pay with</Label>
          <View className="flex-row gap-3">
            {accounts.map((a) => (
              <Pressable
                key={a.method}
                accessibilityRole="radio"
                accessibilityState={{ selected: account.method === a.method }}
                disabled={sending}
                onPress={() => onMethodChange(a.method)}
                className={`flex-1 flex-row items-center gap-2 rounded-2xl border bg-white p-3 ${account.method === a.method ? 'border-primary' : 'border-line'}`}>
                <Text weight="bold" className="flex-1">{a.name}</Text>
                {account.method === a.method ? <Check size={16} color={colors.primary} /> : null}
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {detailsChanged ? <ErrorText>{t('Payment details changed. If you already paid, contact Kadao support before paying again.')}</ErrorText> : null}
      {!reviewed ? (
        <Button title={t('Review QR payment')} icon={<QrCode size={18} color={colors.white} />} onPress={() => {
          confirmation.confirm({
            title: t('Check the payment recipient'),
            message: recipient,
            confirmLabel: t('Show payment details'),
          }, () => { setReviewed(true); onReviewed(); });
        }} />
      ) : (
        <>
          <Card className="items-center gap-3 bg-cream">
            {account.qrUrl ? (
              <Image source={{ uri: account.qrUrl }} accessibilityLabel={`Kadao ${account.name} QR code`} style={{ width: 200, height: 200, borderRadius: 16, backgroundColor: '#fff' }} contentFit="contain" />
            ) : (
              <View className="h-48 w-48 items-center justify-center rounded-2xl bg-white"><QrCode size={48} color={colors.muted} /></View>
            )}
            <View className="gap-1 self-stretch">
              <Text className="text-sm">1. Open {account.name} and scan this QR (save a screenshot of it first if you pay on this phone), or send to {account.accountNumber} ({account.accountName}).</Text>
              <Text className="text-sm">2. Send exactly <Text weight="bold">{pesoExact(amount)}</Text>.</Text>
              <Text className="text-sm">3. Copy the reference number from the receipt and enter it below.</Text>
            </View>
          </Card>

          <Input placeholder="e.g. 5012 345 678901" value={reference} onChangeText={setReference} maxLength={40} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={`${account.name} reference number`} />
          <View className="flex-row items-center gap-3">
            <Pressable onPress={() => void pickProof()} className="flex-row items-center gap-2 rounded-full border border-line bg-white px-4 py-2 active:opacity-80">
              <ImageUp size={16} color={colors.ink} />
              <Text weight="semibold" className="text-sm">{proof ? 'Screenshot added' : 'Add a screenshot (optional)'}</Text>
            </Pressable>
            {proof ? <Text className="text-sm text-muted underline" onPress={() => setProof(null)}>Remove</Text> : null}
          </View>
          <ErrorText>{error}</ErrorText>
          <Button title={`I paid ${pesoExact(amount)}: send for confirmation`} loading={sending} disabled={reference.trim().length < 6} onPress={() => {
            if (reference.trim().length < 6 || sending) return;
            confirmation.confirm({
              title: t('Submit payment for review?'),
              message: t('Confirm you sent {amount} to {name} through {method}. Kadao will check reference {reference}.', {
                amount: pesoExact(amount), name: account.accountName, method: account.name, reference: reference.trim(),
              }),
              confirmLabel: t('Send for review'),
            }, () => { void send(); });
          }} />
        </>
      )}
      {confirmation.dialog}
    </View>
  );
}
