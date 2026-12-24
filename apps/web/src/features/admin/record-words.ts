import { dayText } from "@kadao/core";

import { manilaDateTime, pesoExact } from "@/lib/format";

/** Plain words for stored table names, field names and values, for the Activity log and All records pages. */

const AREAS: Record<string, string> = {
  settingsVersions: "Booking rules", feeSchedules: "Kadao fees", rideRates: "Ride prices", rideCatalogPlaces: "Ride places", fareTables: "Older fares", tenants: "Town and services",
  emailBudget: "Email limits", waitlistLaunches: "Waiting list", pricingChangeRequests: "Fee change requests",
  manualPayments: "QR payments", payments: "Payments", refundRequests: "Cash-outs", refundTransfers: "Refunds", stayRefundRequests: "Stay refunds", businessPayouts: "Business payouts", driverSettlements: "Driver weekly pay",
  drivers: "Drivers", guides: "Guides", resorts: "Stays", restaurants: "Restaurants", rooms: "Rooms", roomClosures: "Closed rooms", freePeople: "Free listings (people)",
  partnerApplications: "Applications", partnerLeads: "Join requests", partnerPapers: "Kadao Trusted papers", partnerStrikes: "Missed bookings",
  profiles: "Accounts", accountInvites: "Invitations",
  destinations: "Destinations", tours: "Tours", terminals: "Driver line", spotPhotos: "Visitor photos", blogPosts: "Blog", listingInquiries: "Customer inquiries",
  bookings: "Rides and tours", resortBookings: "Stay bookings", guideBookings: "Guide bookings", restaurantOrders: "Restaurant orders", restaurantEvents: "Event requests",
  reports: "Reports", bugReports: "Bug reports", sosEvents: "SOS calls", restaurantClaims: "Restaurant refund claims", chatReports: "Reported chats", stayReviews: "Guest reviews", notifications: "Notifications",
};

const words = (name: string) => name.replace(/^_+/, "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export const areaLabel = (table: string) => AREAS[table] ?? capital(words(table));

const FIELDS: Record<string, string> = {
  _id: "Record id", _creationTime: "Created", destinationSlug: "Destination", qrSecret: "QR secret", lat: "Latitude", lng: "Longitude", onDate: "Day", pickupAt: "Pick-up time", checkIn: "Check-in", checkOut: "Check-out",
};

/** "resortId" → "Resort", "payoutAccount" → "Payout account", "completedAt" → "Completed". */
export function fieldLabel(name: string): string {
  return FIELDS[name] ?? capital(words(name.replace(/(?<=[a-z])(Ids?|At|On)$/, "")) || name);
}

/** Money is stored in centavos. Versions, times and percentages next to it are not money. */
const isMoney = (key: string) => /(fare|price|rate|fee|amount|deposit|total|charged|share)/i.test(key) && !/(version|bps|percent|count|at|by|km|hours|minutes|id)$/i.test(key);
const ID = /^[a-z0-9]{31,37}$/;

/** How a stored value reads: pesos, dates and yes/no instead of centavos, timestamps and code. */
export function valueText(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    if (value > 1e12 && value < 1e13) return manilaDateTime(value);
    return isMoney(key) && Number.isInteger(value) ? pesoExact(value) : value.toLocaleString("en-PH", { maximumFractionDigits: 6 });
  }
  if (typeof value === "string" && key === "destinationSlug") return value.split("-").map(capital).join(" ");
  if (typeof value === "string" && /^(status|kind|role|activeRole|method|type|category|tripType|vehicle)$/.test(key)) return capital(words(value));
  if (typeof value === "string") return /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayText(value, true) : value;
  if (Array.isArray(value)) return value.length ? value.map((item) => valueText(key, item)).join(", ") : "—";
  return Object.entries(value).map(([k, v]) => `${fieldLabel(k)}: ${valueText(k, v)}`).join(" · ");
}

/** In a table, a link to another record is a long code: show its start only. */
export const shortValue = (key: string, value: unknown) => (typeof value === "string" && ID.test(value) ? `${value.slice(0, 6)}…` : valueText(key, value));

/** The stored note of an activity entry, with dates in words. */
export const noteText = (detail: string) => detail.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (day) => dayText(day, true)).replace(/ -> /g, " → ");
