import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Box } from '@/components/ui/gluestack';

import { Button, Card, ErrorText, Header, InfoNote, Input, Screen, Text } from '@/components/ui';
import { useSession } from '@/lib/auth';
import { errorMessage, messageForCode, pesoExact } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** Delete the account (app store and Data Privacy Act): erases personal details and unlinks the sign-in. */
export function DeleteAccountScreen() {
  const t = useT();
  const check = useQuery(api.me.deletionCheck, {});
  const remove = useMutation(api.me.deleteAccount);
  const { signOut } = useSession();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await remove({ confirm: 'DELETE' });
      await signOut().catch(() => undefined);
      router.replace('/sign-in');
    } catch (e) {
      setError(t(errorMessage(e)));
      setBusy(false);
    }
  }

  return (
    <Screen header={<Header title="Delete account" />}>
      <Box className="gap-4 px-6">
        <Card className="gap-2">
          <Text className="text-sm">
            Your name, mobile, photo, address, emergency contact, favorites and notifications are erased and you are signed out.
            Bookings, payments, safety reports and the words of your reviews stay without your name. The full list is at kadao.app/delete-account.
          </Text>
        </Card>
        {check === undefined ? <ActivityIndicator color={colors.primary} /> : check.blocker ? (
          <Box className="gap-3">
            <InfoNote tone="warning">{messageForCode(check.blocker)}</InfoNote>
            {check.blocker === 'account_has_credit' ? <Button title="Go to wallet and cash-out" variant="outline" onPress={() => router.push('/tourist/wallet')} /> : null}
            {check.blocker === 'account_needs_staff' ? <Button title="Ask Kadao to delete my account" variant="danger" onPress={() => router.push({ pathname: '/account-request', params: { topic: 'Delete my account' } })} /> : null}
          </Box>
        ) : (
          <Card className="gap-3">
            {check.credit > 0 ? <Text className="text-sm text-danger">You lose your {pesoExact(check.credit)} of promo credit.</Text> : null}
            <Text weight="semibold" className="text-sm">Type DELETE to confirm. This cannot be undone.</Text>
            <Input value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} accessibilityLabel="Type DELETE to confirm" />
            <ErrorText>{error}</ErrorText>
            <Button title="Delete my account" variant="danger" loading={busy} disabled={typed.trim() !== 'DELETE'} onPress={() => void submit()} />
            <Button title="Keep my account" variant="ghost" disabled={busy} onPress={() => router.back()} />
          </Card>
        )}
      </Box>
    </Screen>
  );
}
