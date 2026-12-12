import { api } from '@kadao/backend/api';
import { useConvexAuth, useQuery } from 'convex/react';
import { Redirect } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import { View } from 'react-native';

import { Avatar, Card, EmptyState, Header, LoadingState, Screen, Text } from '@/components/ui';
import { openConversation } from '@/features/chat/chat-link';

export default function Route() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const inbox = useQuery(api.chat.inbox, isAuthenticated ? {} : 'skip');
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  return (
    <Screen header={<Header title="Messages" />}>
      {!inbox ? <LoadingState label="Loading messages…" /> : !inbox.length ? (
        <EmptyState Icon={MessageCircle} title="No conversations yet" body="Open a stay, food order, or event inquiry to start a conversation." />
      ) : (
        <View className="gap-3 px-6">
          {inbox.map((thread) => (
            <Card key={thread.id} className="flex-row items-center gap-3" onPress={() => openConversation(thread.subject)}>
              <Avatar name={thread.name} size={44} />
              <View className="min-w-0 flex-1 gap-1">
                <Text weight="bold" numberOfLines={1}>{thread.name}</Text>
                <Text className="text-xs text-muted">{thread.context}</Text>
                <Text weight={thread.unread ? 'bold' : 'regular'} className="text-sm text-muted" numberOfLines={1}>{thread.preview}</Text>
              </View>
              {thread.unread ? <View accessibilityLabel="Unread" className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}
