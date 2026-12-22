import { api } from '@kadao/backend/api';
import { useConvexAuth, useQuery } from 'convex/react';
import { Redirect, router } from 'expo-router';
import { Bell, ChevronRight, MessageCircle } from 'lucide-react-native';

import { PageTitle, Avatar, EmptyState, Header, LoadingState, RoundButton, Screen, Text } from '@/components/ui';
import { Box, Card, Divider, HStack, Icon, Pressable, VStack } from '@/components/ui/gluestack';
import { openConversation } from '@/features/chat/chat-link';
import { SafetyButton } from '@/features/safety/safety-button';
import { useT } from '@/lib/i18n';
import { timeAgo } from '@/lib/format';

export function MessagesScreen({ inboxTab = false }: { inboxTab?: boolean } = {}) {
  const t = useT();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const inbox = useQuery(api.chat.inbox, isAuthenticated ? {} : 'skip');
  const unreadUpdates = useQuery(api.notifications.unreadCount, inboxTab && isAuthenticated ? {} : 'skip') ?? 0;
  if (!isLoading && !isAuthenticated) return <Redirect href="/sign-in" />;
  return (
    <Screen header={inboxTab ? (
      <Box className="pb-4">
        <PageTitle title={t('Inbox')} right={
          <HStack className="items-center gap-2">
            <RoundButton Icon={Bell} label={t('Updates')} count={unreadUpdates} onPress={() => router.push('/tourist/updates')} />
            <SafetyButton />
          </HStack>
        } />
      </Box>
    ) : <Header title={t('Messages')} />}>
      {!inbox ? <LoadingState label="Loading messages…" /> : !inbox.length ? (
        <EmptyState Icon={MessageCircle} title={t('No conversations yet')} body={t('Open a stay, food order, or event inquiry to start a conversation.')} />
      ) : (
        <Box className="w-full max-w-[640px] self-center px-6">
          <Card className="gap-0 overflow-hidden p-0">
            {inbox.map((thread, index) => (
              <Box key={thread.id}>
                {index > 0 ? <Divider className="ml-[76px]" /> : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={thread.unread ? t('{name}, unread', { name: thread.name }) : thread.name}
                  accessibilityHint={thread.context}
                  onPress={() => openConversation(thread.subject)}
                  className="px-4 py-4 data-[active=true]:bg-cream">
                  <HStack className="items-center gap-3">
                    <Avatar name={thread.name} size={44} />
                    <VStack className="min-w-0 flex-1 gap-1">
                      <HStack className="items-center gap-2">
                        <Text weight={thread.unread ? 'extrabold' : 'bold'} numberOfLines={1} className="min-w-0 flex-1">{thread.name}</Text>
                        <Text className="text-xs text-muted">{t(timeAgo(thread.at))}</Text>
                      </HStack>
                      {thread.context === thread.name ? null : <Text className="text-xs text-muted" numberOfLines={1}>{thread.context}</Text>}
                      <Text weight={thread.unread ? 'semibold' : 'regular'} className={thread.unread ? 'text-sm' : 'text-sm text-muted'} numberOfLines={1}>{thread.preview}</Text>
                    </VStack>
                    {thread.unread ? <Box className="h-2 w-2 rounded-full bg-primary" /> : null}
                    <Icon as={ChevronRight} size="sm" className="text-faint" />
                  </HStack>
                </Pressable>
              </Box>
            ))}
          </Card>
        </Box>
      )}
    </Screen>
  );
}
