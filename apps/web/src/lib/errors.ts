import { ConvexError } from "convex/values";

/** Messages for typed Convex error codes, shared by every console. */
const MESSAGES: Record<string, string> = {
  forbidden: "This account cannot do that.",
  pickup_only_on_check_in_day: "A pick-up can only be requested on the guest's check-in day.",
  offer_expired: "Too late — the offer moved on.",
  on_a_trip: "That driver is on a trip.",
  respond_to_offer_first: "Answer the driver's offer first.",
  wrong_trip_code: "The trip code does not match. Check with the tourist.",
  cash_confirmation_required: "Confirm that the driver received the cash fare.",
  cash_amount_changed: "The amount to collect changed (extra time was confirmed). Check it and confirm again.",
  invalid_status_change: "Only an applicant can be rejected. Suspend an active driver instead.",
  invalid_setting: "A value is out of range. Check the highlighted rules.",
  invalid_approval_ref: "Enter the approval reference (ordinance or resolution number).",
  effective_date_in_past: "The effective date cannot be in the past.",
  invalid_date: "Enter a valid date.",
  fare_table_approved: "Approved fare tables cannot be changed. Create a new draft.",
  unknown_destination: "One of the destinations is not in the catalog.",
  duplicate_destination: "A destination appears twice.",
  demo_reset_disabled: "Reset is only allowed on the demo deployment (DEMO_MODE=true).",
  already_answered: "This request was already answered.",
  pickup_needs_confirmed_booking: "Confirm the booking before requesting a pick-up.",
  pickup_already_requested: "A pick-up was already requested for this guest.",
  no_resort_listing: "This account has no resort listing yet.",
  resort_has_no_fare_zone: "This resort has no TODA fare zone set. Ask the admin.",
  invalid_message: "Write a reply (up to 1,000 characters).",
  request_not_found: "This request is no longer open.",
};

export function errorText(e: unknown): string {
  if (e instanceof ConvexError && typeof e.data === "object" && e.data && "code" in e.data) {
    const data = e.data as { code: string; setting?: string; min?: number; max?: number };
    if (data.code === "fare_table_missing_destinations" && Array.isArray((e.data as { missing?: unknown }).missing)) {
      return `Every destination in the table in force needs a fare. Missing: ${((e.data as { missing: string[] }).missing).join(", ")}.`;
    }
    if (data.code === "invalid_setting" && data.setting) return `“${data.setting}” is out of range${data.min !== undefined ? ` (${data.min}–${data.max})` : ""}.`;
    return MESSAGES[data.code] ?? data.code;
  }
  if (e instanceof Error && !(e instanceof ConvexError) && e.message.startsWith("Enter ")) return e.message;
  return "Something went wrong. Try again.";
}
