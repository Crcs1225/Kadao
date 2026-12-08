import { Redirect, useLocalSearchParams } from 'expo-router';

import { CHAT_KINDS, ChatScreen, type ChatThread } from '@/features/chat/chat-screen';

export default function Route() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  if (!(CHAT_KINDS as readonly string[]).includes(kind) || !id) return <Redirect href="/" />;
  return <ChatScreen thread={{ kind, id } as ChatThread} />;
}
