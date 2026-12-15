"use client";

import { chatQuickReplies, chatWriterRole } from "@kadao/core";
import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { Ban, Flag, MessageCircle, Send, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { errorText } from "@/lib/errors";
import { Button } from "@/components/ui/button";

/** What a booking chat belongs to (same shape as the backend's chatThread). */
export type ChatThread =
  | { kind: "ride"; id: Id<"bookings"> }
  | { kind: "stay"; id: Id<"resortBookings"> }
  | { kind: "order"; id: Id<"restaurantOrders"> }
  | { kind: "event"; id: Id<"restaurantEvents"> };

const timeOf = new Intl.DateTimeFormat("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila" });

function useMinute() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 60_000) * 60_000);
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 60_000) * 60_000), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** "Message …" button with the unread count; opens the chat panel below it. */
export function ChatToggle({ thread, label }: { thread: ChatThread; label: string }) {
  const [open, setOpen] = useState(false);
  const unread = useQuery(api.chat.unread, { thread }) ?? 0;
  return (
    <div className="space-y-3">
      <Button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        variant="outline" className="rounded-2xl border-primary font-bold text-primary hover:bg-primary-soft">
        <MessageCircle size={16} aria-hidden /> {open ? "Hide chat" : label}
        {unread > 0 && !open ? <span className="rounded-full bg-danger px-1.5 text-xs text-white" aria-label={`${unread} unread`}>{unread > 9 ? "9+" : unread}</span> : null}
      </Button>
      {open ? <ChatPanel thread={thread} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

/** Booking chat (decided 2026-12-09): the tourist and the driver, resort or restaurant of one booking. */
export function ChatPanel({ thread, onClose }: { thread: ChatThread; onClose?: () => void }) {
  const now = useMinute();
  const chat = useQuery(api.chat.thread, { thread, now });
  const send = useMutation(api.chat.send);
  const markRead = useMutation(api.chat.markThreadRead);
  const report = useMutation(api.chat.report);
  const setBlocked = useMutation(api.chat.setBlocked);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const list = useRef<HTMLOListElement>(null);
  const lastSeen = useRef<string | null>(null);

  const last = chat?.messages.at(-1);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
    if (!last || last.mine || lastSeen.current === last._id) return;
    lastSeen.current = last._id;
    void markRead({ thread }).catch(() => undefined);
  }, [last, markRead, thread]);

  if (chat === undefined) return <p className="text-sm text-muted">Loading chat…</p>;
  if (chat === null) return <p role="status" className="text-sm text-muted">This chat is unavailable.</p>;

  async function submit(event: React.FormEvent | null, quick?: string) {
    event?.preventDefault();
    const body = (quick ?? text).trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await send({ thread, body });
      if (quick === undefined) setText("");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }

  const blocked = chat.blockedByMe;
  function toggleBlock() {
    if (!blocked && !window.confirm("Block this person? Neither of you can send chat messages to the other. Your booking stays as it is.")) return;
    setError(null);
    void setBlocked({ thread, blocked: !blocked }).catch((e: unknown) => setError(errorText(e)));
  }

  return (
    <section aria-label={`Chat with ${chat.withName ?? "the other side"}`} className="overflow-hidden rounded-3xl border border-line bg-white">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-bold text-ink">{chat.withName ?? "Chat"}</p>
          <p className="truncate text-xs text-muted">{chat.title}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button type="button" onClick={() => setReporting((r) => !r)} aria-label="Report this chat" variant="ghost" size="icon-sm" className="rounded-full text-muted"><Flag size={16} aria-hidden /></Button>
          {chat.withName ? <Button type="button" onClick={toggleBlock} aria-pressed={blocked} aria-label={blocked ? "Unblock this person" : "Block this person"} title={blocked ? "Unblock" : "Block"} variant="ghost" size="icon-sm" className={`rounded-full ${blocked ? "text-danger" : "text-muted"}`}><Ban size={16} aria-hidden /></Button> : null}
          {onClose ? <Button type="button" onClick={onClose} aria-label="Close chat" variant="ghost" size="icon-sm" className="rounded-full text-muted"><X size={16} aria-hidden /></Button> : null}
        </div>
      </header>
      {reporting ? (
        <div className="space-y-2 border-b border-line bg-danger/5 p-4 text-sm">
          {reported ? <p role="status" className="font-semibold">Report sent. Kadao will look into it.</p> : <>
            <p className="text-muted">Kadao staff can then read this chat to look into it. For danger, use SOS.</p>
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={2} aria-label="What happened?" placeholder="What happened?" className="w-full rounded-2xl border border-line p-3" />
            <Button type="button" disabled={reason.trim().length < 5} onClick={() => void report({ thread, reason }).then(() => setReported(true), (e: unknown) => setError(errorText(e)))}
              variant="destructive" className="min-h-10 rounded-2xl">Send report</Button>
          </>}
        </div>
      ) : null}
      <ol ref={list} className="max-h-80 min-h-32 space-y-2 overflow-y-auto bg-cream/50 p-4" aria-live="polite">
        {chat.messages.length === 0 ? <li className="py-6 text-center text-sm text-muted">{chat.open ? `No messages yet. Messages stay in Kadao and are deleted after 90 days.` : chat.closedReason}</li> : null}
        {chat.messages.map((m) => (
          <li key={m._id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.mine ? "rounded-br-sm bg-primary text-white" : "rounded-bl-sm border border-line bg-white text-ink"}`}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className={`mt-1 text-[10px] ${m.mine ? "text-white/70" : "text-faint"}`}>{timeOf.format(m.at)}</p>
            </div>
          </li>
        ))}
      </ol>
      {chat.open ? (
        <form onSubmit={(e) => void submit(e)} className="space-y-2 border-t border-line p-3">
          <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Quick replies">
            {chatQuickReplies(thread.kind, chatWriterRole(thread.kind, chat.withRole)).map((reply) => (
              <Button key={reply} type="button" disabled={sending} onClick={() => void submit(null, reply)}
                variant="secondary" size="sm" className="min-h-9 shrink-0 rounded-full text-xs hover:bg-primary/10">
                {reply}
              </Button>
            ))}
          </div>
          {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={1} aria-label="Message" placeholder="Message"
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void submit(e); } }}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-line px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/20" />
            <button type="submit" disabled={!text.trim() || sending} aria-label="Send" className="grid size-11 place-items-center rounded-2xl bg-primary text-white disabled:opacity-50"><Send size={18} aria-hidden /></button>
          </div>
        </form>
      ) : (
        <div className="space-y-2 border-t border-line p-3 text-center text-sm text-muted">
          <p>{chat.closedReason}</p>
          {error ? <p role="alert" className="text-danger">{error}</p> : null}
          {blocked ? <Button type="button" onClick={toggleBlock} variant="outline" size="sm">Unblock</Button> : null}
        </div>
      )}
    </section>
  );
}
