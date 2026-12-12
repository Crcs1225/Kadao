/** Booking chat kinds: a ride, a stay, a food order or an event inquiry. */
export type ChatKind = "ride" | "stay" | "order" | "event";
export type ChatSide = "tourist" | "driver" | "resort" | "restaurant";

/** Who is writing, from the chat kind and who they are talking to (the tourist, or the business side). */
export function chatWriterRole(kind: ChatKind, withRole: ChatSide): ChatSide {
  if (withRole !== "tourist") return "tourist";
  return kind === "ride" ? "driver" : kind === "stay" ? "resort" : "restaurant";
}

/** One-tap messages, by who is writing and what the chat is about (phone app and web console). */
export function chatQuickReplies(kind: ChatKind, writer: ChatSide): string[] {
  if (writer === "driver") return ["I’m on my way", "I’m at the pickup point", "Running about 5 minutes late", "Where exactly are you?"];
  if (kind === "ride") return ["I’m at the pickup point", "Where are you now?", "I’ll be there in 5 minutes", "Thank you!"];
  if (writer === "resort") return ["Your room is ready", "Check-in is from 2 PM", "See you soon!"];
  if (writer === "restaurant") {
    return kind === "event" ? ["We received your inquiry", "That date is available", "See you soon!"] : ["Your order is ready", "We’re preparing it now", "See you soon!"];
  }
  if (kind === "stay") return ["What time is check-in?", "Is there parking?", "We’ll arrive a bit late"];
  if (kind === "event") return ["Is the date still available?", "Can we bring a cake?", "Thank you!"];
  return ["Is my order ready?", "I’ll be there in 10 minutes", "Thank you!"];
}
