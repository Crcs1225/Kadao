import { api } from '@kadao/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Card, VStack } from '@/components/ui/gluestack';

import { Button, ErrorText, Input, Label, Text, TextButton } from '@/components/ui';
import { errorMessage } from '@/lib/format';

/** Where Kadao emails important news when the app cannot alert this person. Same steps as the website. */
export function AlertEmail({ card = false }: { card?: boolean } = {}) {
  const email = useQuery(api.email.mine, {});
  const add = useMutation(api.email.add);
  const confirm = useMutation(api.email.confirm);
  const remove = useMutation(api.email.remove);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!email || (!email.available && !email.address)) return null;

  const run = (fn: () => Promise<string | null | void>) => {
    setBusy(true);
    setError(null);
    fn().then((problem) => (problem ? setError(problem) : setText('')), (e: unknown) => setError(errorMessage(e))).finally(() => setBusy(false));
  };

  const Content = card ? Card : VStack;
  return (
    <Content className="gap-3">
      <Label>Email for important news</Label>
      {email.waitingFor ? (
        <>
          <Text className="text-sm text-muted">We sent a 6-digit code to {email.waitingFor}.</Text>
          <Input placeholder="Code" accessibilityLabel="Code from the email" keyboardType="number-pad" autoComplete="one-time-code" maxLength={6} value={text} onChangeText={(v) => setText(v.replace(/\D/g, ''))} />
          <Button title="Confirm" loading={busy} disabled={text.length !== 6} onPress={() => run(async () => ((await confirm({ code: text })) ? null : 'That code is not right. Check the email and try again.'))} />
          <TextButton title="Use another address" tone="muted" disabled={busy} onPress={() => run(async () => { await remove({}); })} />
        </>
      ) : email.address ? (
        <>
          <Text className="text-sm">{email.address}</Text>
          {email.added ? <TextButton title="Remove this address" tone="muted" disabled={busy} onPress={() => run(async () => { await remove({}); })} /> : null}
        </>
      ) : (
        <>
          <Text className="text-xs text-muted">Kadao writes here when this phone cannot alert you.</Text>
          <Input placeholder="Email address" accessibilityLabel="Email for important news" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} value={text} onChangeText={setText} />
          <Button title="Send me a code" variant="outline" loading={busy} disabled={!text.trim()} onPress={() => run(async () => { await add({ email: text }); })} />
        </>
      )}
      <ErrorText>{error}</ErrorText>
    </Content>
  );
}
