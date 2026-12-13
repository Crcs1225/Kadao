import { Globe } from 'lucide-react-native';
import type { ReactNode } from 'react';

import { Button, Screen, TabHeader, Text } from '@/components/ui';
import { Divider, VStack } from '@/components/ui/gluestack';
import { openWebPage } from '@/lib/web';

export function AdminPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Screen header={<TabHeader title={title} />}>
      <VStack className="w-full max-w-[720px] self-center gap-4 px-5 pt-3">
        {children}
      </VStack>
    </Screen>
  );
}

export function AdminWebButton({ path, title }: { path: string; title: string }) {
  return <Button title={title} variant="outline" icon={<Globe size={17} />} onPress={() => void openWebPage(path)} />;
}

export function QueueList({ status, count, empty, loadMore, children }: {
  status: 'LoadingFirstPage' | 'CanLoadMore' | 'LoadingMore' | 'Exhausted';
  count: number;
  empty: string;
  loadMore: () => void;
  children: ReactNode;
}) {
  return (
    <VStack className="gap-3">
      {status === 'LoadingFirstPage' ? <Text className="text-sm text-muted">Loading records...</Text> : null}
      {status === 'Exhausted' && !count ? <Text className="text-sm text-muted">{empty}</Text> : null}
      {children}
      {status === 'CanLoadMore' || status === 'LoadingMore' ? (
        <>
          <Divider />
          <Button title="Show more" variant="ghost" loading={status === 'LoadingMore'} onPress={loadMore} />
        </>
      ) : null}
    </VStack>
  );
}
