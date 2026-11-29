import { ConvexError } from "convex/values";

/** Messages for typed Convex error codes, shared by every console. */
const MESSAGES: Record<string, string> = {
  favorite_driver_unavailable: "This driver is no longer available.",
  driver_favorite_limit: "You can save up to 12 drivers. Remove a favorite first.",
  invalid_account_name: "Enter a display name between 1 and 80 characters.",
  account_driver_on_trip: "This driver is on a trip. Wait for the trip to finish before suspending account access.",
  // Tourist booking (same wording as the mobile app).
  advance_booking_unavailable: "Advance booking opens after the pilot. You can book for today or tomorrow.",
  unknown_tour: "That tour is no longer offered.",
  invalid_pickup: "Enter where the driver should pick you up.",
  already_paid: "This booking is already paid.",
  cannot_cancel: "This booking can no longer be cancelled.",
  booking_not_found: "Booking not found.",
  too_many_unpaid: "You have unpaid bookings. Pay or cancel them in My bookings before booking again.",
  booking_expired: "This booking was not paid in time. Book again to get a driver.",
  credit_insufficient: "Your credit no longer covers the fee. Choose how to pay the rest.",
  overtime_changed: "Your driver changed the request. Check the new amount and answer again.",
  no_overtime_to_confirm: "There is no extra time to answer any more.",
  already_rated: "You already rated this trip.",
  cannot_rate: "Only completed trips can be rated.",
  invalid_rating: "Choose 1 to 5 stars.",
  comment_too_long: "Keep the comment under 500 characters.",
  already_reported: "You already reported this trip. The admin is reviewing it.",
  no_driver_to_report: "This trip has no driver to report.",
  report_too_long: "Keep the report under 1,000 characters.",
  suspended: "Your account is suspended. Contact the Kadao admin.",
  not_signed_in: "Your session ended. Sign in again.",
  forbidden: "This account cannot do that.",
  pickup_only_on_check_in_day: "A pick-up can only be requested on the guest's check-in day.",
  offer_expired: "Too late — the offer moved on.",
  on_a_trip: "That driver is on a trip.",
  respond_to_offer_first: "Answer the driver's offer first.",
  wrong_trip_code: "The trip code does not match. Check with the tourist.",
  // Guides (P2-01, P2-02)
  guide_not_found: "That guide is not on Kadao.",
  guide_not_available: "This guide cannot be booked right now.",
  guide_unavailable_on_date: "The guide is not available that day. Pick one of the open days.",
  guide_option_unavailable: "This guide does not offer that option.",
  invalid_hours: "Choose between 1 and 10 hours.",
  invalid_time: "Enter a start time.",
  invalid_group_size: "Group size must be between 1 and 20.",
  not_a_guide: "This account is not a guide account.",
  invalid_profile: "Keep the bio under 500 characters and up to 5 short specialties.",
  invalid_rates: "Rates must be whole pesos above zero (and at most ₱20,000).",
  invalid_certificate: "Enter the certificate number and a future expiry date.",
  guide_rejected: "This guide application was not approved. Contact the LGU tourism office.",
  day_booked: "That day already has a confirmed tour.",
  request_expired: "The scheduled start time has passed.",
  cannot_complete: "A confirmed tour can be marked done once it has started.",
  review_not_found: "Review not found.",
  certificate_missing_or_expired: "This guide needs a valid certificate before approval.",
  wrong_terminal_code: "That is not this terminal's code. Check the sign at the terminal.",
  offer_not_found: "This offer is no longer available.",
  cannot_start: "This trip can no longer be started.",
  cannot_end: "This trip is not in progress.",
  driver_not_approved: "Your driver account is not approved yet (TODA and admin).",
  not_a_driver: "This account is not a driver account.",
  overtime_not_allowed: "Extra time is only for tours under way.",
  overtime_already_confirmed: "The tourist already confirmed extra time for this tour.",
  invalid_overtime: "Choose up to 6 hours, and keep the stop name short.",
  trip_code_locked: "Too many wrong trip codes. Wait 10 minutes and check the code with the tourist.",
  too_many_open_requests: "You already have open requests at this resort. Wait for its answer first.",
  cash_confirmation_required: "Confirm that the driver received the cash fare.",
  cash_amount_changed: "The amount to collect changed (extra time was confirmed). Check it and confirm again.",
  invalid_status_change: "Only an applicant can be rejected. Suspend an active driver instead.",
  invalid_setting: "A value is out of range. Check the highlighted rules.",
  invalid_approval_ref: "Enter the approval reference (ordinance or resolution number).",
  invalid_driver_account: "Check the driver details. Use a valid username and a password with 12 to 72 characters.",
  driver_username_taken: "That username is already in use. Choose another username.",
  effective_date_in_past: "The effective date cannot be in the past.",
  invalid_date: "Enter a valid date.",
  fare_table_approved: "Approved fare tables cannot be changed. Create a new draft.",
  invalid_resort_location: "Enter valid latitude and longitude for the resort pickup point.",
  ride_route_unavailable: "This route has no approved fare for the selected date.",
  ride_quote_changed: "The fare changed. Review the updated price before continuing.",
  invalid_ride_route: "Choose two existing, distinct places and avoid duplicating a fare already listed in this table.",
  unknown_destination: "That destination is not on the TODA fare table.",
  duplicate_destination: "A destination appears twice.",
  demo_reset_disabled: "Reset is only allowed on the demo deployment (DEMO_MODE=true).",
  already_answered: "This request was already answered.",
  // Booking types: two-way rides, stays, restaurant pre-orders.
  invalid_return_time: "Pick a return time at least 30 minutes after the first pickup, the same day.",
  invalid_visit_time: "Pick a date and time at least an hour from now and within the next 14 days.",
  invalid_pax: "Enter the number of people (1 to 30).",
  invalid_note: "Keep the note under 300 characters.",
  dish_unavailable: "A dish in your order is no longer available. Update your order.",
  invalid_order: "Check your order: add at least one dish.",
  order_not_found: "This order no longer exists.",
  restaurant_not_taking_orders: "This restaurant is not taking pre-orders right now.",
  order_too_late: "Your visit is too soon to pay now. Order again with a later time.",
  invalid_order_step: "This order is not at that step.",
  invalid_reason: "Write a short reason (at least 3 characters).",
  payment_not_found: "The payment for this booking was not found.",
  payment_not_refundable: "This payment was already released or refunded.",
  stay_not_found: "This stay no longer exists.",
  deposit_not_due: "The deposit is due once the place confirms your dates.",
  invalid_deposit_percent: "Use a whole number from 0 to 100.",
  pickup_needs_confirmed_booking: "Confirm the booking before requesting a pick-up.",
  pickup_already_requested: "A pick-up was already requested for this guest.",
  no_resort_listing: "This account has no resort listing yet.",
  // Restaurants (P2-12).
  no_restaurant_listing: "Create your restaurant listing first.",
  restaurant_exists: "This account already has a restaurant listing.",
  restaurant_not_found: "This restaurant no longer exists.",
  invalid_restaurant: "Check the restaurant details: name, cuisine, address and opening hours are required.",
  invalid_menu_item: "Check the dish: a name, a category and a price above ₱0 (whole centavos).",
  menu_item_not_found: "This dish is no longer on your menu.",
  menu_full: "The menu is full (150 dishes). Remove a dish first.",
  invalid_photo: "Choose a photo (JPG or PNG) under 5 MB.",
  resort_has_no_fare_zone: "This resort has no TODA fare zone set. Ask the admin.",
  invalid_message: "Write a reply (up to 1,000 characters).",
  request_not_found: "This request is no longer open.",
  // Data console and activity log.
  unknown_table: "That table is not available in the data console.",
  table_read_only: "This table is read-only here. Change it on its own admin page.",
  record_not_found: "This record no longer exists.",
  field_not_searchable: "Hidden fields cannot be searched, filtered or sorted.",
  field_not_hidden: "That field is not hidden.",
  invalid_value: "Check the highlighted value.",
  invalid_page: "That page is out of range.",
  invalid_range: "The start date must be before the end date.",
  invalid_actor: "Choose a person from the list.",
  // Refunds and cash-outs.
  invalid_amount: "Enter an amount above ₱0.",
  invalid_payout: "Enter the account name and the GCash, Maya or bank account number.",
  invalid_reference: "Enter the transfer reference from GCash, Maya or the bank.",
  refund_already_open: "There is already an open cash-out request for this account. It has to be answered first.",
  refund_not_open: "This request was already answered.",
  own_cashout: "You cannot record a cash-out for your own account.",
};

export function errorText(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "object" && e.data && "code" in e.data) {
    const data = e.data as { code: string; setting?: string; min?: number; max?: number };
    if (data.code === "fare_table_missing_destinations" && Array.isArray((e.data as { missing?: unknown }).missing)) {
      return `Every destination in the table in force needs a fare. Missing: ${((e.data as { missing: string[] }).missing).join(", ")}.`;
    }
    if (data.code === "invalid_value") {
      const d = e.data as { field?: string; reason?: string };
      return `“${d.field ?? "Value"}”: ${d.reason ?? "not valid"}.`;
    }
    // Cash-outs send the balance; checkout does not (it keeps its own wording).
    if (data.code === "credit_insufficient" && typeof (e.data as { balance?: unknown }).balance === "number") {
      return `The amount is more than the credit available (₱${((e.data as { balance: number }).balance / 100).toFixed(2)}).`;
    }
    if (data.code === "record_in_use") return `This record is still used by ${(e.data as { usedBy?: string }).usedBy ?? "other records"}, so it cannot be deleted.`;
    if (data.code === "invalid_setting" && data.setting) return `“${data.setting}” is out of range${data.min !== undefined ? ` (${data.min}–${data.max})` : ""}.`;
    return MESSAGES[data.code] ?? data.code;
  }
  if (e instanceof Error && !(e instanceof ConvexError) && e.message.startsWith("Enter ")) return e.message;
  return "Something went wrong. Try again.";
}
