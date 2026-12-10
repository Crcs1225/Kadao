import { Redirect, useLocalSearchParams } from 'expo-router';

import { ResetPasswordScreen } from '@/features/auth/reset-password-screen';
import { useSession } from '@/lib/auth';

export default function Route() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  // These links belong to the older email accounts, not to a website account.
  if (useSession().via === 'clerk') return <Redirect href="/" />;
  return <ResetPasswordScreen code={code} />;
}
