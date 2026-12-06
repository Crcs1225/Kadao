import { formatPeso } from '@kadao/core';
import { ConvexError } from 'convex/values';

import { manilaHour } from './time';

export const peso = (centavos: number) => formatPeso(centavos);

/** Always two decimals, as in the designs (₱60.00). */
/** Kadao credit is always used first; say so with the amounts. `what` names what credit can pay. */
export function creditNote(balance: number, applied: number, what?: string): string | null {
  if (balance <= 0) return null;
  const left = balance - applied;
  return `Your Kadao credit is used first: ${pesoExact(applied)} of your ${pesoExact(balance)} goes to ${what ?? 'this payment'}${left > 0 ? `, ${pesoExact(left)} stays in your wallet` : ', so your wallet goes to ₱0.00'}.`;
}

export const pesoExact = (centavos: number) =>
  `₱${(centavos / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function greeting(now = Date.now()) {
  const h = manilaHour(now);
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

export function shortDateTime(ms: number) {
  return new Date(ms).toLocaleString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const MESSAGES: Record<string, string> = {
  advance_booking_unavailable: 'Advance booking opens after the pilot. You can book for today or tomorrow.',
  unknown_destination: 'That destination is not on the TODA fare table.',
  invalid_guest_contact: "Enter a valid phone number or an HTTPS Facebook or Messenger link.",
  invalid_pickup: 'Please enter where we should pick you up.',
  already_paid: 'This booking is already paid.',
  cannot_cancel: 'This booking can no longer be cancelled in the app.',
  claim_unavailable: 'A refund can be asked only on a served order.',
  claim_already_filed: 'You already asked for a refund on this order.',
  claim_window_closed: 'The time to ask for a refund on this order has passed.',
  claim_not_open: 'This claim was already answered.',
  claim_cannot_escalate: 'You can ask Kadao once the restaurant declines, or if it has not answered in time.',
  invalid_claim: 'Check the amount (at most the dishes total) and describe what happened.',
  driver_not_late_yet: 'Your driver still has time to arrive. Try again after the time shown.',
  cannot_cancel_trip: 'A trip already under way cannot be cancelled. End it with the passenger.',
  booking_not_found: 'Booking not found.',
  not_signed_in: 'Please sign in again.',
  suspended: 'Your account is suspended. Please contact support.',
  too_many_unpaid: 'You have unpaid bookings. Pay or cancel them in Trips before booking again.',
  username_signup_closed: 'New accounts sign up with an email. Tap "Create account".',
  profile_reserved: 'This username belongs to a demo account. Ask the admin to run seed:demoAccounts.',
  profile_missing: 'Your profile is not set up yet. Please sign in again.',
  wrong_terminal_code: "That is not this terminal's code. Check the sign at the terminal.",
  terminal_code_locked: "Too many incorrect terminal codes. Try again in 10 minutes.",
  driver_update_required: "Update the Kadao app to check in.",
  service_coming_soon: "This service isn’t accepting new bookings yet.",
  driver_role_busy: "Finish your current trip or respond to the open offer before switching dashboards.",
  upload_rate_limited: "Too many uploads. Wait a minute and try again.",
  on_a_trip: 'Finish your current trip before checking in again.',
  respond_to_offer_first: 'Accept or decline the current offer first.',
  offer_expired: 'Too late — this offer has moved on to the next driver.',
  offer_not_found: 'This offer is no longer available.',
  wrong_trip_code: 'Wrong trip code. Ask the tourist to show the code in their app.',
  cannot_start: 'This trip can no longer be started.',
  cannot_end: 'This trip is not in progress.',
  driver_not_approved: 'Your driver account is not approved yet (TODA + admin).',
  not_a_driver: 'This account is not a driver account.',
  forbidden: 'This account cannot do that.',
  trip_code_locked: 'Too many wrong trip codes. Wait 10 minutes and ask the tourist to show the code in their app.',
  too_many_open_requests: 'You already have open requests at this resort. Wait for its answer first.',
  booking_expired: 'This booking was not paid in time. Book again to get a driver.',
  credit_insufficient: 'Your credit no longer covers the fee. Choose how to pay the rest.',
  cash_amount_changed: 'The amount to collect changed (extra time was confirmed). Check the new amount and end the trip again.',
  already_reported: 'You already reported this trip. The admin is reviewing it.',
  overtime_changed: 'Your driver changed the request. Check the new amount and answer again.',
  no_overtime_to_confirm: 'There is no extra time to answer any more.',
  resort_not_on_kadao: 'This resort is not on Kadao yet, so it cannot receive messages. Contact it directly.',
  restaurant_not_found: 'This restaurant is not available.',
  restaurant_not_taking_orders: 'This restaurant is not taking orders right now.',
  restaurant_closed_then: 'The restaurant is closed at that time. Pick a time within its opening hours.',
  invalid_visit_time: 'Pick a time at least an hour from now and within the next 14 days (24h, e.g. 18:30).',
  invalid_pax: 'Enter 1 to 30 people.',
  fulfillment_unavailable: 'This restaurant does not offer that option.',
  invalid_delivery_address: 'Enter the delivery address (5 to 200 characters).',
  dish_unavailable: 'A dish in your order is no longer available. Remove it and try again.',
  invalid_order: 'Check the dishes in your order.',
  order_too_late: 'It is too close to the visit time to pay. Order for a later time.',
  invalid_location: 'The location looks wrong. Check the GPS and try again.',
  invalid_amount: 'Enter an amount above ₱0.',
  invalid_payout: 'Enter the account name and the GCash, Maya or bank account number.',
  invalid_reason: 'Write a short reason (at least 3 characters).',
  refund_already_open: 'There is already an open cash-out request. It has to be answered first.',
  invalid_details: 'Check your details.',
};

/** User-facing message for a Convex error thrown with `{ code }`. */
export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === 'object' && e.data && 'code' in e.data) {
    const code = String((e.data as { code: unknown }).code);
    return MESSAGES[code] ?? 'Something went wrong. Please try again.';
  }
  return 'Something went wrong. Please check your connection and try again.';
}
