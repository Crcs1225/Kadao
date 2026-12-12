import { useConvexAuth } from 'convex/react';
import { Redirect, useLocalSearchParams } from 'expo-router';

import { Header, InfoNote, LoadingState, Screen } from '@/components/ui';
import { CHAT_KINDS } from '@/features/chat/chat-screen';

export default function Route() {
  const { kind, id } = useLocalSearchParams<{ kind?: string; id?: string }>();
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <Screen><LoadingState label="Opening conversation…" /></Screen>;
  if (!isAuthenticated) return <Redirect href="/sign-in" />;
  // The server validates the id itself: a malformed link shows "unavailable" instead of crashing.
  const valid = id && kind && (CHAT_KINDS as readonly string[]).includes(kind);
  return valid ? <Redirect href={{ pathname: '/chat/[kind]/[id]', params: { kind, id } }} /> :
    <Screen header={<Header title="Conversation" />}><InfoNote>This conversation is unavailable.</InfoNote></Screen>;
}
