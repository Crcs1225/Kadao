import { useLocalSearchParams } from 'expo-router';

import { ValidateEmailScreen } from '@/features/auth/validate-email-screen';

export default function Route() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <ValidateEmailScreen code={code} />;
}
