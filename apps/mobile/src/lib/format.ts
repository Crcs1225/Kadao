import { describeError, formatPesoExact as pesoExact } from '@kadao/core';
import { ConvexError } from 'convex/values';

import { manilaHour } from './time';
import { SignOutTimeout } from './sign-out';

export { formatPeso as peso, formatPesoExact as pesoExact } from '@kadao/core';

/** Kadao credit is always used first; say so with the amounts. `what` names what credit can pay. */
export function creditNote(balance: number, applied: number, what?: string): string | null {
  if (balance <= 0) return null;
  const left = balance - applied;
  return `Your Kadao credit is used first: ${pesoExact(applied)} of your ${pesoExact(balance)} goes to ${what ?? 'this payment'}${left > 0 ? `, ${pesoExact(left)} stays in your wallet` : ', so your wallet goes to ₱0.00'}.`;
}

export function greeting(now = Date.now()) {
  const h = manilaHour(now);
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function shortDateTime(ms: number) {
  return new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** How long ago, short enough for a list: now, 5m, 3h, 2d. */
export function timeAgo(ms: number, now = Date.now()) {
  const m = Math.round((now - ms) / 60_000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

/** The message for a backend error code (for codes a query returns rather than throws). */
export const messageForCode = (code: string) => describeError(code);

/** An error whose message is already written for the person using the app. */
export class UserFacingError extends Error {}

/** What to show for anything a Convex call threw. The sentences are in packages/core errors.ts. */
export function errorMessage(e: unknown): string {
  if (e instanceof SignOutTimeout || e instanceof UserFacingError) return e.message;
  return e instanceof ConvexError ? describeError(e.data) : 'Something went wrong. Please check your connection and try again.';
}
