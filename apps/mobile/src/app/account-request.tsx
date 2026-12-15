import { api } from '@kadao/backend/api';
import { useConvexAuth, useMutation, useQuery } from 'convex/react';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, Header, InfoNote, Input, LoadingState, Screen, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';

export default function Route() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const request = useQuery(api.accountRequests.mine, isAuthenticated ? {} : 'skip');
  const submit = useMutation(api.accountRequests.submit);
  const { topic: asked } = useLocalSearchParams<{ topic?: string }>();
  const [topic, setTopic] = useState(asked?.slice(0, 80) ?? '');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await submit({ topic, details });
      setTopic('');
      setDetails('');
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen header={<Header title="Help & Support" />}>
      {request === undefined ? <LoadingState label="Loading your request…" /> : (
        <Box className="gap-4 px-6">
          {request ? (
            <Card className="gap-2">
              <Badge label={request.status === 'open' ? 'Awaiting review' : 'Answered'} tone={request.status === 'open' ? 'warning' : 'success'} />
              <Text weight="bold">{request.topic}</Text>
              <Text className="text-muted">{request.details}</Text>
              {request.response ? <InfoNote>{request.response}</InfoNote> : null}
            </Card>
          ) : null}
          {request?.status !== 'open' ? (
            <Card className="gap-3">
              <Text weight="extrabold" className="text-lg">Request an account change</Text>
              <Text className="text-sm text-muted">Tell Kadao which verified detail you need help changing. Keep passwords and document numbers out of your message.</Text>
              <Input value={topic} onChangeText={setTopic} placeholder="Subject" accessibilityLabel="Subject" maxLength={80} editable={!busy} />
              <Input value={details} onChangeText={setDetails} placeholder="What would you like Kadao to do?" accessibilityLabel="Request details"
                multiline maxLength={1500} className="min-h-24" editable={!busy} />
              {error ? <InfoNote tone="error">{error}</InfoNote> : null}
              <Button title="Send to Kadao" loading={busy} disabled={topic.trim().length < 3 || details.trim().length < 10} onPress={() => void send()} />
            </Card>
          ) : null}
        </Box>
      )}
    </Screen>
  );
}
