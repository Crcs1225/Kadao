import { api } from '@kadao/backend/api';
import { colors } from '@kadao/ui';
import { useQuery } from 'convex/react';
import { router } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Text } from '@/components/ui';
import { cn } from '@/lib/cn';

import type { ChatThread } from './chat-screen';

export const openChat = (thread: ChatThread) => router.push({ pathname: '/chat/[kind]/[id]', params: { kind: thread.kind, id: thread.id } });

/** "Message …" button with the number of unread messages. */
export function ChatButton({ thread, label, className }: { thread: ChatThread; label: string; className?: string }) {
  const unread = useQuery(api.chat.unread, { thread }) ?? 0;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `${label}, ${unread} unread` : label}
      onPress={() => openChat(thread)}
      className={cn('min-h-12 flex-row items-center justify-center gap-2 rounded-full border border-primary bg-white px-5 active:opacity-80', className)}>
      <MessageCircle size={18} color={colors.primary} />
      <Text weight="bold" className="text-primary">{label}</Text>
      {unread > 0 ? (
        <Box className="min-w-5 items-center rounded-full bg-danger px-1.5">
          <Text weight="bold" className="text-[11px] text-white">{unread > 9 ? '9+' : unread}</Text>
        </Box>
      ) : null}
    </Pressable>
  );
}
