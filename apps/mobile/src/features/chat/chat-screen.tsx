import { api } from '@kadao/backend/api';
import type { Id } from '@kadao/backend/dataModel';
import { colors } from '@kadao/ui';
import { useAction, useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import type { FunctionArgs, FunctionReturnType } from 'convex/server';
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState } from 'expo-audio';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect } from 'expo-router';
import { Check, CheckCheck, ChevronRight, ImagePlus, MessageCircle, Mic, Send, Square, X } from 'lucide-react-native';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, View } from 'react-native';

import { Avatar, Button, Card, ConfirmDialog, EmptyState, Header, InfoNote, Input, LoadingState, Screen, Text } from '@/components/ui';
import { cn } from '@/lib/cn';
import { errorMessage } from '@/lib/format';
import { manilaToday } from '@/lib/time';
import { ChatLinkPreview, VoiceNote } from './chat-media';

export type ChatSubject = FunctionArgs<typeof api.chat.details>['subject'];
type Message = FunctionReturnType<typeof api.chat.messages>['page'][number];
type Attachment = NonNullable<FunctionArgs<typeof api.chat.send>['attachment']>;
const reactions = ['👍', '❤️', '🙏'] as const;
const timeFormat = new Intl.DateTimeFormat('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
const dayFormat = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' });
/** Long voice notes would fail the 5 MB upload check only after recording, so recording stops here. */
const MAX_VOICE_MS = 120_000;
type Details = NonNullable<FunctionReturnType<typeof api.chat.details>>;

const MAX_TIMER_MS = 2 ** 31 - 1;

/** True once the booking's chat window has closed; flips on time while the screen stays open. */
function useChatClosed(closesAt: number | null) {
  const [passed, setPassed] = useState<number | null>(() => (closesAt !== null && Date.now() >= closesAt ? closesAt : null));
  useEffect(() => {
    if (closesAt === null) return;
    const remaining = Math.max(0, closesAt - Date.now());
    if (remaining > MAX_TIMER_MS) return;
    const timer = setTimeout(() => setPassed(closesAt), remaining);
    return () => clearTimeout(timer);
  }, [closesAt]);
  return closesAt !== null && passed === closesAt;
}

/** The other person's "typing…" flag, from its own tiny query so pings never re-render the whole chat. */
function useOtherTyping(threadId: Id<'chatThreads'> | null) {
  const until = useQuery(api.chat.typingUntil, threadId ? { threadId } : 'skip') ?? 0;
  const [expired, setExpired] = useState(0);
  useEffect(() => {
    if (until <= 0) return;
    const timer = setTimeout(() => setExpired(until), Math.max(0, until - Date.now()));
    return () => clearTimeout(timer);
  }, [until]);
  return until > 0 && expired !== until;
}

function SwipeReply({ children, disabled, onReply }: { children: ReactNode; disabled: boolean; onReply: () => void }) {
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => !disabled && dx > 22 && dx > Math.abs(dy) * 1.5,
    onPanResponderRelease: (_, { dx }) => { if (dx > 42) onReply(); },
  }), [disabled, onReply]);
  return <View {...swipe.panHandlers}>{children}</View>;
}

export function ChatScreen({ subject }: { subject: ChatSubject }) {
  const details = useQuery(api.chat.details, { subject });
  if (details === undefined) {
    return <Screen header={<Header title="Conversation" />}><LoadingState label="Opening conversation…" /></Screen>;
  }
  if (!details) {
    return <Screen header={<Header title="Conversation" />}><EmptyState Icon={MessageCircle} title="Conversation unavailable" /></Screen>;
  }
  return <Conversation subject={subject} details={details} />;
}

function Conversation({ subject, details }: { subject: ChatSubject; details: Details }) {
  const messages = usePaginatedQuery(api.chat.messages, { subject }, { initialNumItems: 24 });
  const send = useMutation(api.chat.send);
  const markRead = useMutation(api.chat.markRead);
  const react = useMutation(api.chat.react);
  const remove = useMutation(api.chat.remove);
  const typing = useMutation(api.chat.typing);
  const upload = useAction(api.media.upload);
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recording = useAudioRecorderState(recorder);
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<{ uri: string; mime: string; type: Attachment['type'] } | null>(null);
  const [reply, setReply] = useState<Message | null>(null);
  const [selected, setSelected] = useState<Message | null>(null);
  const [sending, setSending] = useState(false);
  const [recordBusy, setRecordBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<Message | null>(null);
  const [error, setError] = useState<string | null>(null);
  const closed = useChatClosed(details.closesAt);
  const otherTyping = useOtherTyping(details.threadId);
  const pending = useRef(false);
  const retry = useRef<{ text: string; replyTo?: Id<'chatMessages'>; clientId: string; uri?: string; attachment?: Attachment } | null>(null);
  const lastTyping = useRef(0);
  const latest = messages.results[0];
  // Your own newest message is already read for you (send marks it): skip the extra write.
  const latestUnreadId = latest && !latest.mine ? latest.id : undefined;
  const { kind, id } = subject;
  useFocusEffect(useCallback(() => {
    if (latestUnreadId) void markRead({ subject: { kind, id }, messageId: latestUnreadId }).catch(() => undefined);
  }, [kind, id, latestUnreadId, markRead]));
  useFocusEffect(useCallback(() => () => {
    if (recorder.isRecording) {
      void recorder.stop().catch(() => undefined)
        .finally(() => void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined));
    }
  }, [recorder]));


  function changeDraft(value: string) {
    setDraft(value);
    const now = Date.now();
    if (value.trim() && now - lastTyping.current > 2800) {
      lastTyping.current = now;
      void typing({ subject }).catch(() => undefined);
    }
  }

  async function pickPhoto() {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.65 });
      const asset = result.assets?.[0];
      if (!result.canceled && asset) setAttachment({ uri: asset.uri, mime: asset.mimeType ?? 'image/jpeg', type: 'photo' });
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  useEffect(() => {
    if (recording.isRecording && recording.durationMillis >= MAX_VOICE_MS && !recordBusy) void recordVoice();
    // recordVoice reads the latest recorder state; only the duration should trigger this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording.durationMillis]);

  async function recordVoice() {
    setRecordBusy(true);
    setError(null);
    try {
      if (recording.isRecording || recorder.isRecording) {
        await recorder.stop();
        await setAudioModeAsync({ allowsRecording: false });
        if (recorder.uri) setAttachment({ uri: recorder.uri, mime: 'audio/mp4', type: 'voice' });
      } else {
        const permission = await requestRecordingPermissionsAsync();
        if (!permission.granted) {
          setError('Allow microphone access to record a voice note.');
          return;
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
      }
    } catch (cause) {
      void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      setError(errorMessage(cause));
    } finally {
      setRecordBusy(false);
    }
  }

  async function submit() {
    const text = draft.trim();
    if ((!text && !attachment) || pending.current || recording.isRecording || closed) return;
    pending.current = true;
    setSending(true);
    setError(null);
    const replyTo = reply?.id;
    const previous = retry.current;
    const payload: NonNullable<typeof retry.current> = previous?.text === text && previous.replyTo === replyTo && previous.uri === attachment?.uri
      ? previous : { text, replyTo, uri: attachment?.uri, clientId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}` };
    retry.current = payload;
    try {
      if (attachment && !payload.attachment) {
        const bytes = await (await fetch(attachment.uri)).arrayBuffer();
        if (bytes.byteLength > 5 * 1024 * 1024) {
          setError('Choose an attachment smaller than 5 MB.');
          return;
        }
        const id = await upload({ purpose: attachment.type === 'photo' ? 'chat_photo' : 'chat_voice', mime: attachment.mime, bytes });
        payload.attachment = { id, type: attachment.type };
      }
      await send({ subject, text, replyTo, clientId: payload.clientId, attachment: payload.attachment });
      retry.current = null;
      setDraft('');
      setReply(null);
      setAttachment(null);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      pending.current = false;
      setSending(false);
    }
  }

  async function act(action: () => Promise<unknown>) {
    setSelected(null);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }

  const openActions = useCallback((message: Message) => setSelected(message), []);
  const startReply = useCallback((message: Message) => setReply(message), []);
  const results = messages.results;
  const renderItem = useCallback(({ item, index }: { item: Message; index: number }) => (
    <MessageRow item={item} older={results[index + 1]} readByOther={details.otherReadAt >= item.at}
      canReply={!closed} onReply={startReply} onActions={openActions} />
  ), [results, details.otherReadAt, closed, startReply, openActions]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
      <Screen scroll={false} header={
        <Header title={details.name} titleContent={
          <ConversationIdentity details={details} typing={otherTyping} />
        } />
      } footer={closed ? (
        <View className="gap-2">
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          <InfoNote>This chat closed 24 hours after the booking ended. Messages are kept for 90 days. For help, email support@kadao.app.</InfoNote>
        </View>
      ) : (
        <View className="gap-2">
          {error ? <InfoNote tone="error">{error}</InfoNote> : null}
          {reply ? (
            <View className="flex-row items-center gap-2 rounded-xl border-l-4 border-primary bg-primary-soft px-3 py-2">
              <View className="flex-1">
                <Text weight="bold" className="text-xs">Replying to {reply.mine ? 'your message' : details.name}</Text>
                <Text numberOfLines={1} className="text-sm text-muted">{reply.text || (reply.attachment?.type === 'voice' ? 'Voice note' : 'Photo')}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" onPress={() => setReply(null)} hitSlop={10}>
                <X size={20} color={colors.muted} />
              </Pressable>
            </View>
          ) : null}
          {attachment ? (
            <View className="flex-row items-center justify-between rounded-xl bg-primary-soft px-3 py-2">
              <Text className="flex-1 text-sm">{attachment.type === 'photo' ? 'Photo attached' : 'Voice note ready'}</Text>
              <Pressable accessibilityRole="button" disabled={sending} accessibilityLabel="Remove attachment" onPress={() => setAttachment(null)} hitSlop={10}><X size={20} color={colors.muted} /></Pressable>
            </View>
          ) : null}
          {recording.isRecording ? <Text className="text-xs text-danger">Recording · {Math.floor(recording.durationMillis / 1000)}s of {MAX_VOICE_MS / 1000}s</Text> : null}
          <View className="flex-row items-end gap-2">
            <Pressable accessibilityRole="button" accessibilityLabel="Attach photo" disabled={sending || recording.isRecording}
              onPress={() => void pickPhoto()} className="h-11 w-9 items-center justify-center">
              <ImagePlus size={20} color={colors.primary} />
            </Pressable>
            {Platform.OS !== 'web' ? (
              <Pressable accessibilityRole="button" accessibilityLabel={recording.isRecording ? 'Stop recording' : 'Record voice note'}
                disabled={sending || recordBusy} onPress={() => void recordVoice()} className="h-11 w-9 items-center justify-center">
                {recording.isRecording ? <Square size={19} color={colors.danger} /> : <Mic size={20} color={colors.primary} />}
              </Pressable>
            ) : null}
            <View className="min-w-0 flex-1">
              <Input value={draft} onChangeText={changeDraft} editable={!sending} multiline maxLength={2000}
                placeholder="Write a message" accessibilityLabel="Message" className="min-h-12 max-h-28" />
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Send message" accessibilityState={{ disabled: sending || recording.isRecording || (!draft.trim() && !attachment), busy: sending }}
              disabled={sending || recording.isRecording || (!draft.trim() && !attachment)} onPress={() => void submit()}
              className={cn('h-12 w-12 items-center justify-center rounded-full bg-primary', !draft.trim() && !attachment && 'opacity-40')}>
              <Send size={20} color={colors.white} />
            </Pressable>
          </View>
        </View>
      )}>
        {messages.status === 'LoadingFirstPage' ? <LoadingState label="Loading messages…" /> : messages.results.length === 0 ? (
          <EmptyState Icon={MessageCircle} title={closed ? 'No messages' : 'Start the conversation'}
            body={closed ? 'This booking ended without any messages.' : 'Ask about this booking or share a detail with the other person.'} />
        ) : (
          <FlatList
            inverted
            data={messages.results}
            keyExtractor={(message) => message.id}
            keyboardShouldPersistTaps="handled"
            contentContainerClassName="px-6 py-4"
            onEndReached={() => { if (messages.status === 'CanLoadMore') messages.loadMore(24); }}
            renderItem={renderItem}
            removeClippedSubviews={Platform.OS === 'android'}
            windowSize={11}
          />
        )}
      </Screen>
      <Modal visible={selected !== null} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <View className="flex-1 justify-end bg-ink/40 px-6 pb-8">
          <Pressable className="absolute inset-0" onPress={() => setSelected(null)} accessibilityLabel="Close message actions" />
          {selected ? (
            <Card className="gap-3">
              <Text numberOfLines={3} className="text-muted">{selected.text || (selected.attachment?.type === 'voice' ? 'Voice note' : 'Photo')}</Text>
              {closed ? null : <View className="flex-row gap-2">
                {reactions.map((reaction) => (
                  <Button key={reaction} title={reaction} variant="outline" className="flex-1" accessibilityLabel={`React ${reaction}`}
                    onPress={() => void act(() => react({ subject, messageId: selected.id, reaction }))} />
                ))}
              </View>}
              {closed ? null : <Button title="Reply" variant="secondary" onPress={() => { setReply(selected); setSelected(null); }} />}
              {selected.mine ? <Button title="Remove message" variant="outline" textClassName="text-danger"
                onPress={() => { setConfirmRemove(selected); setSelected(null); }} /> : null}
              <Button title="Close" variant="ghost" onPress={() => setSelected(null)} />
            </Card>
          ) : null}
        </View>
      </Modal>
      <ConfirmDialog open={confirmRemove !== null} tone="danger" title="Remove this message?" confirmLabel="Remove"
        message="It will be removed for both of you. This cannot be undone."
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => {
          const target = confirmRemove;
          setConfirmRemove(null);
          if (target) void act(() => remove({ subject, messageId: target.id }));
        }} />
    </KeyboardAvoidingView>
  );
}

const MessageRow = memo(function MessageRow({ item, older, readByOther, canReply, onReply, onActions }: {
  item: Message;
  older: Message | undefined;
  readByOther: boolean;
  canReply: boolean;
  onReply: (message: Message) => void;
  onActions: (message: Message) => void;
}) {
  return (
    <View>
      {(!older || manilaToday(older.at) !== manilaToday(item.at)) ? (
        <Text className="my-3 text-center text-xs text-muted">{dayFormat.format(item.at)}</Text>
      ) : null}
      <View className={cn('max-w-[84%]', item.mine ? 'self-end' : 'self-start', older?.mine === item.mine ? 'mt-1' : 'mt-3')}>
        <SwipeReply disabled={item.removed || !canReply} onReply={() => onReply(item)}>
          <Pressable disabled={item.removed} onLongPress={() => onActions(item)}
            accessibilityHint={item.removed ? undefined : 'Long press for message actions'}
            className={cn('gap-1 rounded-[20px] px-4 py-2.5', item.mine ? 'rounded-br-md bg-primary-soft' : 'rounded-bl-md border border-line bg-white')}>
            {item.quote ? <Text numberOfLines={2} className="rounded-lg border-l-2 border-primary bg-white px-2 py-1 text-xs text-muted">{item.quote}</Text> : null}
            {item.attachment?.type === 'photo' && item.attachment.url ? (
              <Image source={{ uri: item.attachment.url }} accessibilityLabel="Shared photo" contentFit="cover"
                style={{ width: 170, height: 135, borderRadius: 12 }} />
            ) : null}
            {item.attachment?.type === 'voice' && item.attachment.url ? <VoiceNote url={item.attachment.url} /> : null}
            {item.removed || item.text ? <Text className={cn('text-base', item.removed && 'italic text-muted')}>{item.removed ? 'Message removed' : item.text}</Text> : null}
            {item.text ? <ChatLinkPreview text={item.text} /> : null}
            <View className="flex-row items-center justify-end gap-1">
              <Text className="text-[11px] text-muted">{timeFormat.format(item.at)}</Text>
              {item.mine && !item.removed ? (readByOther
                ? <CheckCheck accessibilityLabel="Read" size={15} color={colors.primary} />
                : <Check accessibilityLabel="Sent" size={15} color={colors.muted} />) : null}
            </View>
          </Pressable>
        </SwipeReply>
        {item.reaction || item.otherReaction ? (
          <Text className="ml-2 mt-0.5 self-start rounded-full bg-white px-2 text-xs">{[item.reaction, item.otherReaction].filter(Boolean).join(' ')}</Text>
        ) : null}
      </View>
    </View>
  );
});

function ConversationIdentity({ details, typing }: { details: Details; typing: boolean }) {
  const listing = details.listing;
  const content = (
    <>
      <Avatar name={details.name} photoUrl={details.photoUrl} size={40} />
      <View className="min-w-0 flex-1">
        <Text weight="bold" numberOfLines={1}>{details.name}</Text>
        <Text numberOfLines={1} className="text-xs text-muted">{typing ? 'Typing…' : details.context}</Text>
      </View>
      {listing ? <ChevronRight size={18} color={colors.muted} /> : null}
    </>
  );
  if (!listing) return <View className="min-h-11 flex-row items-center gap-3">{content}</View>;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`Open ${details.name} profile`}
      accessibilityHint={details.context}
      className="min-h-11 flex-row items-center gap-3 rounded-xl"
      onPress={() => {
        if (listing.kind === 'stay') router.push({ pathname: '/tourist/resorts/[resortId]', params: { resortId: listing.id } });
        else router.push({ pathname: '/tourist/restaurants/[restaurantId]', params: { restaurantId: listing.id } });
      }}>
      {content}
    </Pressable>
  );
}
