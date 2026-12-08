import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Flag, Send } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';

import { Button, Card, Chip, Header, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/format';

export type ChatThread =
  | { kind: 'ride'; id: Id<'bookings'> }
  | { kind: 'stay'; id: Id<'resortBookings'> }
  | { kind: 'order'; id: Id<'restaurantOrders'> }
  | { kind: 'event'; id: Id<'restaurantEvents'> };

export const CHAT_KINDS = ['ride', 'stay', 'order', 'event'] as const;

/** One-tap messages, by who is writing and what the chat is about. */
function quickReplies(kind: ChatThread['kind'], meRole: 'tourist' | 'driver' | 'resort' | 'restaurant'): string[] {
  if (meRole === 'driver') return ['I’m on my way', 'I’m at the pickup point', 'Running about 5 minutes late', 'Where exactly are you?'];
  if (kind === 'ride') return ['I’m at the pickup point', 'Where are you now?', 'I’ll be there in 5 minutes', 'Thank you!'];
  if (meRole === 'resort') return ['Your room is ready', 'Check-in is from 2 PM', 'See you soon!'];
  if (meRole === 'restaurant') return ['Your order is ready', 'We’re preparing it now', 'See you soon!'];
  if (kind === 'stay') return ['What time is check-in?', 'Is there parking?', 'We’ll arrive a bit late'];
  return ['Is my order ready?', 'I’ll be there in 10 minutes', 'Thank you!'];
}

const timeOf = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const dayOf = new Intl.DateTimeFormat('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' });

/** Rounded to the minute so the chat query stays cached between renders, and re-checked each minute (open/closed). */
function useMinute() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 60_000) * 60_000);
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 60_000) * 60_000), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** Booking chat (decided 2026-12-09): the tourist and the driver, resort or restaurant of one booking. */
export function ChatScreen({ thread }: { thread: ChatThread }) {
  const now = useMinute();
  const chat = useQuery(api.chat.thread, { thread, now });
  const send = useMutation(api.chat.send);
  const markRead = useMutation(api.chat.markThreadRead);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const lastSeen = useRef<string | null>(null);

  // Reading the chat marks it read, also when a new message arrives while it is open.
  const last = chat?.messages.at(-1);
  useEffect(() => {
    if (!last || last.mine || lastSeen.current === last._id) return;
    lastSeen.current = last._id;
    void markRead({ thread }).catch(() => undefined);
  }, [last, markRead, thread]);

  if (chat === undefined) {
    return <Screen header={<Header title="Chat" />}><ActivityIndicator className="mt-16" color={colors.primary} /></Screen>;
  }

  async function submit(body: string) {
    const message = body.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    try {
      await send({ thread, body: message });
      setText('');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  const meRole = chat.withRole === 'tourist' ? (thread.kind === 'ride' ? 'driver' : thread.kind === 'stay' ? 'resort' : 'restaurant') : 'tourist';
  const messages = [...chat.messages].reverse(); // newest first for the inverted list
  const reportButton = (
    <Pressable accessibilityRole="button" accessibilityLabel="Report this chat" hitSlop={8} onPress={() => setReporting((r) => !r)} className="h-11 w-11 items-center justify-center rounded-full border border-line bg-white active:opacity-70">
      <Flag size={18} color={colors.muted} />
    </Pressable>
  );

  return (
    <Screen scroll={false} header={<Header title={chat.withName ?? 'Chat'} right={reportButton} />}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <Text className="-mt-2 px-6 pb-2 text-center text-xs text-muted" numberOfLines={1}>{chat.title}</Text>
        {reporting ? <ReportBox thread={thread} onDone={() => setReporting(false)} /> : null}
        <FlatList
          inverted
          data={messages}
          keyExtractor={(m) => m._id}
          contentContainerClassName="gap-2 px-4 py-3"
          ListEmptyComponent={
            <View className="items-center px-6 py-10" style={{ transform: [{ scaleY: -1 }] }}>
              <Text className="text-center text-sm text-muted">
                {chat.open ? `Say hello to ${chat.withName ?? 'them'}. Messages stay in Kadao and are deleted after 90 days.` : chat.closedReason}
              </Text>
            </View>
          }
          renderItem={({ item, index }) => {
            const older = messages[index + 1];
            const newDay = !older || dayOf.format(older.at) !== dayOf.format(item.at);
            const seen = item.mine && index === messages.findIndex((m) => m.mine) && chat.theyReadAt >= item.at;
            return (
              <View>
                {newDay ? <Text className="my-2 text-center text-[11px] text-faint">{dayOf.format(item.at)}</Text> : null}
                <View className={cn('max-w-[80%] rounded-3xl px-4 py-2', item.mine ? 'self-end rounded-br-md bg-primary' : 'self-start rounded-bl-md border border-line bg-white')}>
                  <Text className={item.mine ? 'text-white' : 'text-ink'}>{item.body}</Text>
                  <Text className={cn('mt-1 text-[10px]', item.mine ? 'text-white/70' : 'text-faint')}>{timeOf.format(item.at)}{seen ? ' · Seen' : ''}</Text>
                </View>
              </View>
            );
          }}
        />
        {chat.open ? (
          <View className="gap-2 border-t border-line bg-white px-4 pb-6 pt-3">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-2">
              {quickReplies(thread.kind, meRole).map((q) => <Chip key={q} label={q} selected={false} onPress={() => void submit(q)} />)}
            </ScrollView>
            {error ? <Text className="text-sm text-danger">{error}</Text> : null}
            <View className="flex-row items-end gap-2">
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Message"
                placeholderTextColor={colors.faint}
                multiline
                maxLength={1000}
                accessibilityLabel="Message"
                className="max-h-32 min-h-12 flex-1 rounded-3xl bg-cream px-4 py-3 font-sans text-base text-ink"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                disabled={!text.trim() || sending}
                onPress={() => void submit(text)}
                className={cn('h-12 w-12 items-center justify-center rounded-full bg-primary', (!text.trim() || sending) && 'opacity-40')}>
                {sending ? <ActivityIndicator color={colors.white} /> : <Send size={20} color={colors.white} />}
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="border-t border-line bg-white px-6 pb-8 pt-4">
            <Text className="text-center text-sm text-muted">{chat.closedReason}</Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

function ReportBox({ thread, onDone }: { thread: ChatThread; onDone: () => void }) {
  const report = useMutation(api.chat.report);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card className="mx-4 mb-2 gap-2">
      <Text weight="bold">Report this chat</Text>
      <Text className="text-xs text-muted">Kadao staff can then read this chat to look into it. For danger, use SOS.</Text>
      <TextInput value={reason} onChangeText={setReason} placeholder="What happened?" placeholderTextColor={colors.faint} maxLength={500} multiline accessibilityLabel="Reason" className="min-h-16 rounded-2xl bg-cream p-3 font-sans text-ink" />
      <View className="flex-row gap-2">
        <Button title="Send report" variant="danger" className="flex-1" loading={busy} disabled={reason.trim().length < 5} onPress={() => {
          setBusy(true);
          report({ thread, reason })
            .then(() => { Alert.alert('Report sent', 'Thank you. Kadao will look into it.'); onDone(); }, (e: unknown) => Alert.alert('Could not send', errorMessage(e)))
            .finally(() => setBusy(false));
        }} />
        <Button title="Cancel" variant="outline" className="flex-1" onPress={onDone} />
      </View>
    </Card>
  );
}
