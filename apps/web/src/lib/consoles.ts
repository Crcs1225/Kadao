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
    role: "restaurant",
    href: "/restaurant",
    title: "Restaurant dashboard",
    summary: "Restaurant profile and menu (pre-orders and refund claims come next).",
    features: [
      "Profile, opening hours and photo",
      "Menu with prices, photos and sold-out switch",
      "Listed for tourists once the Kadao admin approves it",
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

const PORTALS = { tourist: "/dashboard", driver: "/driver", guide: "/guide" } as const;
const ROLE_AREAS: { role: Role; href: string }[] = [
  ...CONSOLES,
  { role: "tourist", href: PORTALS.tourist },
  { role: "driver", href: PORTALS.driver },
  { role: "guide", href: PORTALS.guide },
];

export function homeForRole(role: Role): string {
  switch (role) {
    case "tourist":
    case "driver":
    case "guide":
      return PORTALS[role];
    // The super admin works in the admin console (with its extra Data and Activity pages).
    case "super_admin":
      return consoleFor("admin").href;
    default: return consoleFor(role).href;
  }
}

/**
 * The admin (and super admin) also opens the dispatcher and LGU views. Not the resort or accountant consoles:
 * those act on the owner's own listing and on refunds, which the admin role has no rights to.
 */
const ADMIN_CAN_OPEN: readonly WebRole[] = ["admin", "toda_dispatcher", "lgu_viewer"];

export function canOpenConsole(role: Role, consoleRole: Role) {
  const adminLike = role === "admin" || role === "super_admin";
  return role === consoleRole || (adminLike && ADMIN_CAN_OPEN.some((allowed) => allowed === consoleRole));
}

/** Admin console pages only a super admin opens (the server enforces the same rule). */
export const SUPER_ADMIN_PATHS = ["/admin/data"] as const;

/** Match a protected role area and its descendants, never a similarly named public page. */
export function roleForPath(path: string): Role | undefined {
  return ROLE_AREAS.find(({ href }) => path === href || path.startsWith(`${href}/`))?.role;
}

/** Public guide and stay detail pages can resume after tourist sign-in. */
export function touristReturnPath(path: string | null): string | null {
  return path !== null && /^\/(?:guides|resorts|dashboard\/restaurants)\/[a-z0-9]{1,128}$/.test(path) ? path : null;
}

export function allowedConsoles(role: Role) {
  return CONSOLES.filter((console) => canOpenConsole(role, console.role));
}
