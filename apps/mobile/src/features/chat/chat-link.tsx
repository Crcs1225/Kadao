import { router } from 'expo-router';
import { MessageCircle } from 'lucide-react-native';

import { Button, Icon } from '@/components/ui';

import type { ChatThread } from './chat-screen';

type ChatSubject = { kind: ChatThread['kind']; id: string };

export function openConversation(subject: ChatSubject) {
  router.push({ pathname: '/chat/[kind]/[id]', params: { kind: subject.kind, id: subject.id } });
}

export function ChatButton({ subject, label }: { subject: ChatSubject; label: string }) {
  return <Button title={label} variant="outline" icon={<Icon as={MessageCircle} size="md" className="text-primary" />}
    onPress={() => openConversation(subject)} />;
}
