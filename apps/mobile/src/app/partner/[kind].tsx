import { PARTNER_KINDS } from '@kadao/core';
import { Redirect, useLocalSearchParams } from 'expo-router';

import { PartnerFormScreen } from '@/features/partners/partner-form-screen';

export default function Route() {
  const { kind } = useLocalSearchParams<{ kind: string }>();
  const known = PARTNER_KINDS.find((k) => k === kind);
  return known ? <PartnerFormScreen kind={known} /> : <Redirect href="/partner" />;
}
