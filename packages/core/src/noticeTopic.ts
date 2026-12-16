export type NoticeTopic = "promotion" | "chat" | "safety" | "money" | "papers" | "food" | "ride" | "stay" | "tour" | "booking" | "other";

/** First match wins: a refund of a stay is about the money, a guest pick-up is about the ride. */
const WORDS: [NoticeTopic, RegExp][] = [
  ["safety", /\b(sos|safety|emergency|report|checks your trip|left something)\b/i],
  ["money", /\b(refund(ed)?|payouts?|paid|pay|payment|deposit|fees?|receipt|credit|cash-out|charged)\b/i],
  ["papers", /\b(permit|clearance|certificate|papers?|licen[sc]e)\b/i],
  ["food", /\b(pre-order|order|event|restaurant|menu)\b/i],
  ["ride", /\b(drivers?|rides?|trip|pick-up)\b/i],
  ["tour", /\b(tours?|guides?|guide you)\b/i],
  ["stay", /\b(stays?|place|resort)\b/i],
];

/** What a notice is about, for its icon. Notices keep only a type, so the title decides. */
export function noticeTopic(n: { type: "booking" | "promotion" | "system"; title: string; chat?: unknown; bookingId?: unknown }): NoticeTopic {
  if (n.type === "promotion") return "promotion";
  if (n.chat) return "chat";
  const found = WORDS.find(([, words]) => words.test(n.title));
  if (found) return found[0];
  return n.bookingId ? "ride" : n.type === "booking" ? "booking" : "other";
}
