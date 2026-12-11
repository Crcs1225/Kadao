import { ChangePasswordScreen, ClerkChangePasswordScreen } from '@/features/auth/change-password-screen';
import { useSession } from '@/lib/auth';

export default function Route() {
  return useSession().via === 'clerk' ? <ClerkChangePasswordScreen /> : <ChangePasswordScreen />;
}
