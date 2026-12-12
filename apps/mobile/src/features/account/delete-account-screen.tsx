import { api } from '@kadao/backend/api';
import { useAuthActions } from '@convex-dev/auth/react';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

import { Button, ConfirmDialog, enterStep, Header, InfoNote, Input, ListSkeleton, MotionView, Screen, Text } from '@/components/ui';
import { errorMessage, messageForCode } from '@/lib/format';

/** Delete the account (app store and Data Privacy Act): erases personal details and unlinks the sign-in. */
export function DeleteAccountScreen() {
  const check = useQuery(api.me.deletionCheck, {});
  const remove = useMutation(api.me.deleteAccount);
  const { signOut } = useAuthActions();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await remove({ confirm: 'DELETE' });
      await signOut().catch(() => undefined);
      router.replace('/welcome');
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <Screen header={<Header title="Delete account" />}>
      <View className="gap-4 px-6">
        <MotionView entering={enterStep(0)} className="items-center gap-3 py-4">
          <View className="h-20 w-20 items-center justify-center rounded-full border-4 border-white bg-danger-soft shadow-soft">
            <Trash2 size={32} color={colors.danger} />
          </View>
          <Text weight="extrabold" className="text-center text-xl">
            Delete your Kadao account?
          </Text>
        </MotionView>
        <InfoNote tone="warning">
          Your name, mobile, photo, address, emergency contact, favorites and notifications are erased and you are signed out. Paid bookings and payments stay
          on record without your details, as the law requires.
        </InfoNote>
        {check === undefined ? (
          <ListSkeleton count={1} />
        ) : check.blocker ? (
          <View className="gap-3">
            <InfoNote tone="error">{messageForCode(check.blocker)}</InfoNote>
            {check.blocker === 'account_has_credit' ? (
              <Button title="Go to wallet and cash-out" variant="outline" onPress={() => router.push('/tourist/wallet')} />
            ) : null}
          </View>
        ) : (
          <View className="gap-3">
            <Text weight="semibold" className="text-sm">
              Type DELETE to confirm. This cannot be undone.
            </Text>
            <Input value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Type DELETE to confirm" />
            {error ? <InfoNote tone="error">{error}</InfoNote> : null}
            <Button title="Delete my account" variant="danger" disabled={typed.trim() !== 'DELETE'} onPress={() => setConfirming(true)} />
            <Button title="Keep my account" variant="ghost" disabled={busy} onPress={() => router.back()} />
          </View>
        )}
      </View>
      <ConfirmDialog
        open={confirming}
        tone="danger"
        icon={<Trash2 size={24} color={colors.danger} />}
        title="Last check"
        message="Your account is deleted right away. This cannot be undone."
        confirmLabel="Delete"
        loading={busy}
        onConfirm={() => void submit()}
        onClose={() => setConfirming(false)}
      />
    </Screen>
  );
}
