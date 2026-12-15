import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { chatQuickReplies, chatWriterRole } from '@kadao/core';
import { colors } from '@kadao/ui';
import { useMutation, useQuery } from 'convex/react';
import { Ban, Flag, Send } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Pressable, Box } from '@/components/ui/gluestack';

import { Button, Card, Chip, ConfirmDialog, ErrorText, Header, Input, Loading, RoundButton, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/format';

export type ChatThread =
  | { kind: 'ride'; id: Id<'bookings'> }
  | { kind: 'stay'; id: Id<'resortBookings'> }
  | { kind: 'order'; id: Id<'restaurantOrders'> }
  | { kind: 'event'; id: Id<'restaurantEvents'> };

export const CHAT_KINDS = ['ride', 'stay', 'order', 'event'] as const;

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
  const setBlocked = useMutation(api.chat.setBlocked);
  const [askBlock, setAskBlock] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const lastSeen = useRef<string | null>(null);

  // Reading the chat marks it read, also when a new message arrives while it is open.
  const last = chat?.messages.at(-1);
  useEffect(() => {
    if (!last || last.mine || lastSeen.current === last._id) return;
    lastSeen.current = last._id;
    void markRead({ thread }).catch(() => undefined);
  }, [last, markRead, thread]);

  if (chat === undefined) {
    return <Screen header={<Header title="Chat" />}><Loading /></Screen>;
  }
  if (chat === null) {
    return (
      <Screen header={<Header title="Chat" />}>
        <Text className="px-6 py-10 text-center text-sm text-muted">This chat is unavailable. It may belong to another account, or the booking no longer exists.</Text>
      </Screen>
    );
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

  async function changeBlock(blocked: boolean) {
    if (blocking) return;
    setBlocking(true);
    setError(null);
    try {
      await setBlocked({ thread, blocked });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBlocking(false);
      setAskBlock(false);
    }
  }

  const replies = chatQuickReplies(thread.kind, chatWriterRole(thread.kind, chat.withRole));
  const messages = [...chat.messages].reverse(); // newest first for the inverted list
  const actions = (
    <Box className="flex-row gap-2">
      <RoundButton Icon={Flag} label="Report this chat" onPress={() => setReporting((r) => !r)} />
      {chat.withName && !chat.blockedByMe ? <RoundButton Icon={Ban} label={`Block ${chat.withName}`} onPress={() => setAskBlock(true)} /> : null}
    </Box>
  );

  return (
    <Screen scroll={false} header={<Header title={chat.withName ?? 'Chat'} subtitle={chat.title} right={actions} />}>
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        {reporting ? <ReportBox thread={thread} onDone={() => setReporting(false)} /> : null}
        <FlatList
          inverted
          data={messages}
          keyExtractor={(m) => m._id}
          contentContainerClassName="gap-2 px-4 py-3"
          ListEmptyComponent={
            <Box className="items-center px-6 py-10" style={{ transform: [{ scaleY: -1 }] }}>
              <Text className="text-center text-sm text-muted">
                {chat.open ? `Say hello to ${chat.withName ?? 'them'}. Messages stay in Kadao and are deleted after 90 days.` : chat.closedReason}
              </Text>
            </Box>
          }
          renderItem={({ item, index }) => {
            const older = messages[index + 1];
            const newDay = !older || dayOf.format(older.at) !== dayOf.format(item.at);
            const seen = item.mine && index === messages.findIndex((m) => m.mine) && chat.theyReadAt >= item.at;
            return (
              <Box>
                {newDay ? <Text className="my-2 text-center text-[11px] text-faint">{dayOf.format(item.at)}</Text> : null}
                <Box className={cn('max-w-[80%] rounded-3xl px-4 py-2', item.mine ? 'self-end rounded-br-md bg-primary' : 'self-start rounded-bl-md border border-line bg-white')}>
                  <Text className={item.mine ? 'text-white' : 'text-ink'}>{item.body}</Text>
                  <Text className={cn('mt-1 text-[10px]', item.mine ? 'text-white/70' : 'text-faint')}>{timeOf.format(item.at)}{seen ? ' · Seen' : ''}</Text>
                </Box>
              </Box>
            );
          }}
        />
        {chat.open ? (
          <Box className="gap-2 border-t border-line bg-white px-4 pb-6 pt-3">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerClassName="gap-2">
              {replies.map((q) => <Chip key={q} label={q} selected={false} onPress={() => void submit(q)} />)}
            </ScrollView>
            <ErrorText>{error}</ErrorText>
            <Box className="flex-row items-end gap-2">
              <Input multiline value={text} onChangeText={setText} placeholder="Message" maxLength={1000} accessibilityLabel="Message" className="max-h-32 min-h-12 flex-1" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send"
                disabled={!text.trim() || sending}
                onPress={() => void submit(text)}
                className={cn('h-12 w-12 items-center justify-center rounded-full bg-primary', (!text.trim() || sending) && 'opacity-40')}>
                {sending ? <ActivityIndicator color={colors.white} /> : <Send size={20} color={colors.white} />}
              </Pressable>
            </Box>
          </Box>
        ) : (
          <Box className="border-t border-line bg-white px-6 pb-8 pt-4">
            <Text className="text-center text-sm text-muted">{chat.closedReason}</Text>
            <ErrorText>{error}</ErrorText>
            {chat.blockedByMe ? <Button title="Unblock" variant="outline" className="mt-3" loading={blocking} onPress={() => void changeBlock(false)} /> : null}
          </Box>
        )}
      </KeyboardAvoidingView>
      <ConfirmDialog open={askBlock} tone="danger" icon={<Ban size={24} color={colors.danger} />} title={`Block ${chat.withName ?? 'this person'}?`}
        message="Neither of you can send chat messages to the other. Your booking stays as it is. You can unblock them here."
        confirmLabel="Block" loading={blocking} onConfirm={() => void changeBlock(true)} onClose={() => setAskBlock(false)} />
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
      <Input multiline value={reason} onChangeText={setReason} placeholder="What happened?" maxLength={500} accessibilityLabel="Reason" />
      <Box className="flex-row gap-2">
        <Button title="Send report" variant="danger" className="flex-1" loading={busy} disabled={reason.trim().length < 5} onPress={() => {
          setBusy(true);
          report({ thread, reason })
            .then(() => { Alert.alert('Report sent', 'Thank you. Kadao will look into it.'); onDone(); }, (e: unknown) => Alert.alert('Could not send', errorMessage(e)))
            .finally(() => setBusy(false));
        }} />
        <Button title="Cancel" variant="outline" className="flex-1" onPress={onDone} />
      </Box>
    </Card>
  );
}
