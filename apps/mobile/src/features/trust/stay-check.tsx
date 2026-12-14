import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { Box } from '@/components/ui/gluestack';

import { Button, Text } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { useT } from '@/lib/i18n';

/** G-10 "Did you stay?": Yes or No on the notice, once. */
export function StayCheck({ inquiryId }: { inquiryId: Id<'listingInquiries'> }) {
  const t = useT();
  const q = useQuery(api.listingInquiries.stayQuestion, { inquiryId });
  const answer = useMutation(api.listingInquiries.answerStay);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  if (!q) return null;
  if (q.answer) return <Text weight="semibold" className="mt-2 text-sm text-success">{q.answer === 'stayed' ? t('Thanks! You answered Yes.') : t('Thanks! You answered No.')}</Text>;
  async function send(stayed: boolean) {
    setPending(true);
    setError('');
    try {
      await answer({ inquiryId, stayed });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <Box className="mt-2 gap-2">
      <Box className="flex-row gap-2">
        <Button title={q.kind === 'resort' ? t('Yes, I stayed') : t('Yes, I ate there')} disabled={pending} onPress={() => void send(true)} className="flex-1" />
        <Button title={t('No')} variant="secondary" disabled={pending} onPress={() => void send(false)} className="flex-1" />
      </Box>
      {error ? <Text className="text-sm text-danger">{error}</Text> : null}
    </Box>
  );
}
