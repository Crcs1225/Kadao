import type { Role, WebRole } from "@kadao/core";

export interface ConsoleInfo {
  role: WebRole;
  href: string;
  title: string;
  summary: string;
  features: string[];
}

/** One web app, one section per web role. Access will be gated by the signed-in user's role. */
export const CONSOLES: ConsoleInfo[] = [
  {
    role: "resort",
    href: "/resort",
    title: "Resort dashboard",
    summary: "Listings, rooms, calendar and bookings for resort owners.",
    features: [
      "Listing with photos, room types, rates and house rules",
      "Business permit upload with expiry reminders",
      "Availability calendar and booking management",
      "Request a driver pick-up linked to a booking",
      "Reply to guest reviews",
    ],
  },
  {
    role: "toda_dispatcher",
    href: "/dispatcher",
    title: "TODA dispatcher",
    summary: "Live queue and assisted mode for drivers without smartphones.",
    features: ["Live view of the queue: checked in, on a trip", "Accept an offer for a driver by call or SMS", "Record check-ins"],
  },
  {
    role: "admin",
    href: "/admin",
    title: "Admin",
    summary: "Verification, fares, fees, queue rules, disputes and payouts.",
    features: [
      "Verify drivers, guides and resorts; track document expiry",
      "Edit versioned fare tables, booking fee, overtime and cutoff",
      "Set queue rules: accept window, free skips, tour rotation",
      "Reports, incidents, disputes and suspensions",
      "Driver fee-share payouts and promo credit",
    ],
  },
  {
    role: "lgu_viewer",
    href: "/lgu",
    title: "LGU viewer",
    summary: "Read-only view of approved fares, permits, incidents and booking totals.",
    features: ["Approved fare table versions", "Resort permit status", "Incident log", "Booking totals"],
  },
  {
    role: "accountant",
    href: "/accountant",
    title: "Accountant",
    summary: "Cash refund requests and payment references, nothing else.",
    features: ["Queue of refund requests with booking details", "Approve or reject", "Mark as sent with a payment reference"],
  },
];

export const consoleFor = (role: WebRole): ConsoleInfo => {
  const info = CONSOLES.find((c) => c.role === role);
  if (!info) throw new Error(`No console for role ${role}`);
  return info;
};

/**
 * The admin also opens the dispatcher and LGU views. Not the resort or accountant consoles:
 * those act on the owner's own listing and on refunds, which the admin role has no rights to.
 */
const ADMIN_CAN_OPEN: readonly WebRole[] = ["admin", "toda_dispatcher", "lgu_viewer"];

export function canOpenConsole(role: Role, consoleRole: WebRole) {
  return role === consoleRole || (role === "admin" && ADMIN_CAN_OPEN.includes(consoleRole));
}

export function allowedConsoles(role: Role) {
  return CONSOLES.filter((console) => canOpenConsole(role, console.role));
}
