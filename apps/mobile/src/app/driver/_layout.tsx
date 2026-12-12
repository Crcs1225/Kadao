import { Stack } from 'expo-router';

import { RoleGate } from '@/features/auth/role-gate';

export default function DriverLayout() {
  return (
    <RoleGate role="driver">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFF4F4' } }} />
    </RoleGate>
  );
}
