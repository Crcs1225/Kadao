import { useLocalSearchParams } from 'expo-router';

import { ResetPasswordScreen } from '@/features/auth/reset-password-screen';

export default function Route() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  return <ResetPasswordScreen code={code} />;
}
