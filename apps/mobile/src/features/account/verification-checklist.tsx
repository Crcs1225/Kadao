import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import { CheckCircle2, Circle } from 'lucide-react-native';
import { Box } from '@/components/ui/gluestack';

import { Badge, Card, Label, Text } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { colors } from '@kadao/ui';

/** G-06 "Get verified": what the partner still needs for the blue Verified badge (papers are checked by Kadao). */
export function VerificationChecklist() {
  const t = useT();
  const c = useQuery(api.verification.mine, {});
  if (!c) return null;
  // "Valid until Jan 31, 2027" / "Expired on Jan 31, 2027" come from the server; translate the words, keep the date.
  const detail = (text: string) => {
    const m = /^(.*?)(Valid until|Expired on) (.+)$/.exec(text);
    if (!m) return text;
    return `${m[1]}${m[2] === 'Valid until' ? t('Valid until {date}', { date: m[3]! }) : t('Expired on {date}', { date: m[3]! })}`;
  };
  return (
    <Card className="gap-2">
      <Box className="flex-row items-center justify-between gap-2">
        <Label>{t('Get verified')}</Label>
        <Badge label={c.verified ? t('Verified') : t('Pending')} tone={c.verified ? 'primary' : 'warning'} />
      </Box>
      {!c.verified ? <Text className="text-xs text-muted">{c.kind === 'driver' || c.kind === 'boat' ? t('Show Kadao these papers to get the blue Verified badge and keep getting jobs.') : t('Show Kadao these papers to get the blue Verified badge. You can take bookings without it.')}</Text> : null}
      {c.items.map((i) => (
        <Box key={i.id} className="flex-row items-start gap-2">
          {i.done ? <CheckCircle2 size={18} color={colors.success} /> : <Circle size={18} color={colors.faint} />}
          <Box className="flex-1">
            <Text className="text-sm" weight={i.done ? 'regular' : 'semibold'}>{t(i.label)}</Text>
            {i.detail ? <Text className={`text-xs ${i.detail.includes('Expired') ? 'text-danger' : 'text-muted'}`}>{detail(i.detail)}</Text> : null}
          </Box>
        </Box>
      ))}
    </Card>
  );
}
