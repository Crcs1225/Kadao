import { colors } from '@kadao/ui';
import { MessageSquare, Phone, Share2 } from 'lucide-react-native';
import { useState } from 'react';
import { Linking } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Badge, Button, Card, ErrorText, Text } from '@/components/ui';
import type { Contact } from '@/features/offline/kit';
import { useWaiting } from '@/features/offline/outbox';
import { useT } from '@/lib/i18n';

import type { EmergencyNumber } from './emergency-numbers';
import { shareSos, SOS_FALLBACK_ERROR, textSos, type SosTrip } from './sos';

/** Tell Kadao and someone you trust, and call for help. Uses no server data, so it also works without signal. */
export function SosPanel({ owner, trip, contact, numbers }: { owner: string | null; trip: SosTrip; contact: Contact | null; numbers: EmergencyNumber[] }) {
  const t = useT();
  const [busy, setBusy] = useState<'share' | 'text' | null>(null);
  const [pressed, setPressed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const waiting = useWaiting().some((e) => e.kind === 'sos' && e.owner === owner);

  async function go(how: 'share' | 'text', fn: () => Promise<unknown>) {
    if (busy) return;
    setBusy(how);
    setError(null);
    setPressed(true);
    try {
      await fn();
    } catch {
      setError(SOS_FALLBACK_ERROR);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Box className="mt-6 gap-3 px-6">
        <Button title={t('SOS · share my location')} variant="danger" icon={<Share2 size={18} color={colors.white} />} loading={busy === 'share'} onPress={() => void go('share', () => shareSos(owner, trip))} />
        {contact ? (
          <Button title={t('SOS · text {name}', { name: contact.name })} variant="outline" icon={<MessageSquare size={18} color={colors.ink} />} loading={busy === 'text'} onPress={() => void go('text', () => textSos(owner, trip, contact.phone))} />
        ) : null}
        {waiting ? (
          <Text accessibilityRole="alert" className="rounded-2xl bg-warning-soft p-3 text-sm">{t('Kadao does not know yet: there is no signal. Your phone keeps trying. Call 911 or text someone now.')}</Text>
        ) : pressed && !busy && owner ? (
          <Text accessibilityRole="alert" className="rounded-2xl bg-success-soft p-3 text-sm">{t('Kadao was told and will call you.')}</Text>
        ) : null}
        <ErrorText>{error}</ErrorText>
      </Box>
      <Box className="mt-6 gap-3 px-6">
        {numbers.map((n) => (
          <Card key={n.label} className="flex-row items-center gap-4">
            <Box className="flex-1">
              <Text weight="bold">{n.label}</Text>
              <Box className="mt-1 flex-row items-center gap-2">
                <Text className="text-sm text-muted">{n.number}</Text>
                {!n.verified ? <Badge label={t('To verify')} tone="warning" /> : null}
              </Box>
            </Box>
            {n.verified ? (
              <Pressable
                accessibilityLabel={`Call ${n.label}`}
                onPress={() => void Linking.openURL(`tel:${n.number.replace(/[^+\d]/g, '')}`).catch(() => setError(t('Could not open the dialer. Dial {number} yourself.', { number: n.number })))}
                className="h-12 w-12 items-center justify-center rounded-full bg-danger active:opacity-80">
                <Phone size={20} color={colors.white} />
              </Pressable>
            ) : null}
          </Card>
        ))}
      </Box>
    </>
  );
}
