import { router } from 'expo-router';

import { InterestPicker } from '@/features/auth/interest-picker';
import { useProfile } from '@/lib/session';

export default function Route() {
  const profile = useProfile();
  if (!profile) return null;
  const backToProfile = () => router.dismissTo('/tourist/profile');
  return <InterestPicker initial={profile.travelInterests ?? []} onSaved={backToProfile} onBack={backToProfile} />;
}
