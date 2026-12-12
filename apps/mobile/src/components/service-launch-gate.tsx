import { api } from '@kadao/backend/api';
import { SERVICE_LABELS, type LaunchService } from '@kadao/core';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator } from 'react-native';

import { Card, Header, Screen, Text } from '@/components/ui';
import { useTenant } from '@/lib/session';

export function ServiceLaunchGate({ service, children }: { service: LaunchService; children: ReactNode }) {
  const { tenantSlug } = useTenant();
  const launch = useQuery(api.catalog.launchStatus, { tenantSlug });
  if (launch && launch.services?.[service] !== false) return <>{children}</>;

  return (
    <Screen header={<Header title={SERVICE_LABELS[service]} onBack={() => router.back()} />}>
      {launch ? (
        <Card className="mx-4 mt-4 gap-2">
          <Text weight="bold" className="text-lg">
            Coming soon
          </Text>
          <Text className="text-sm text-muted">Check back soon: this service is not open in your area yet.</Text>
        </Card>
      ) : (
        <ActivityIndicator className="mt-8" accessibilityLabel="Checking service availability" />
      )}
    </Screen>
  );
}
