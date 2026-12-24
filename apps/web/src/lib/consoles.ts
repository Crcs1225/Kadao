import type { Role, WebRole } from "@kadao/core";

export interface ConsoleInfo {
  role: WebRole;
  href: string;
  title: string;
  summary: string;
  features: string[];
  /** Pages inside this console, shown under it in the menu (the first is the overview). */
  sections?: { href: string; title: string }[];
}

/** One web app, one section per web role. Access will be gated by the signed-in user's role. */
export const CONSOLES: ConsoleInfo[] = [
  {
    role: "resort",
    href: "/resort",
    title: "Resort dashboard",
    summary: "Listings, rooms, calendar and bookings for resort owners.",
    sections: [
      { href: "/resort", title: "Dashboard" },
      { href: "/resort/listing", title: "My Listing" },
      { href: "/resort/rooms", title: "Rooms & Rates" },
      { href: "/resort/bookings", title: "Bookings" },
      { href: "/resort/calendar", title: "Calendar" },
      { href: "/resort/reviews", title: "Guests & Reviews" },
      { href: "/resort/driver-requests", title: "Driver Requests" },
      { href: "/resort/reports", title: "Reports" },
      { href: "/resort/payouts", title: "Payouts" },
      { href: "/resort/updates", title: "Updates" },
      { href: "/resort/settings", title: "Settings" },
    ],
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
    summary: "Pre-orders, event inquiries, menu, riders and online takings for restaurant owners.",
    features: [
      "Overview: orders to answer, today's kitchen and online takings",
      "Pre-orders through the kitchen phases; event inquiries",
      "Menu with prices, photos and sold-out switch; own delivery riders",
      "Listed for tourists once the Kadao admin approves it",
    ],
    sections: [
      { href: "/restaurant", title: "Overview" },
      { href: "/restaurant/orders", title: "Orders" },
      { href: "/restaurant/events", title: "Events" },
      { href: "/restaurant/menu", title: "Menu" },
      { href: "/restaurant/riders", title: "Riders" },
      { href: "/restaurant/payouts", title: "Payouts" },
      { href: "/restaurant/settings", title: "Settings" },
      { href: "/restaurant/updates", title: "Updates" },
    ],
  },
  {
    role: "toda_dispatcher",
    href: "/dispatcher",
    title: "Dispatcher",
    summary: "Online drivers and assisted mode for drivers without smartphones.",
    features: ["Live view of drivers: online, on a trip, offline", "Accept an offer for a driver by call or SMS", "Set a driver online or offline"],
  },
  {
    role: "admin",
    href: "/admin",
    title: "Admin",
    summary: "Verification, ride rates, fees, dispatch rules, disputes and payouts.",
    features: [
      "Verify drivers, guides and resorts; track document expiry",
      "Publish ride rates, booking fee, overtime and cutoff",
      "Set dispatch rules: accept window, free skips, tour rotation",
      "Reports, incidents, disputes and suspensions",
      "Payouts to restaurants and resorts, drivers' fee shares and promo credit",
      "Confirm customers' GCash and Maya QR payments; the Super Admin sets the QR codes",
    ],
  },
  {
    role: "lgu_viewer",
    href: "/lgu",
    title: "LGU viewer",
    summary: "Bookings, safety reports, permits, ride rates and Kadao fees.",
    features: ["Ride rates and Kadao fees", "Resort permit status", "Incident log", "Booking totals"],
  },
  {
    role: "accountant",
    href: "/accountant",
    title: "Accountant",
    summary: "Customers' cash-out requests.",
    sections: [
      { href: "/accountant", title: "Cash-outs" },
      { href: "/accountant/updates", title: "Updates" },
    ],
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
export const SUPER_ADMIN_PATHS = ["/admin/data", "/admin/demo", "/admin/health"] as const;

/** Match a protected role area and its descendants, never a similarly named public page. */
export function roleForPath(path: string): Role | undefined {
  return ROLE_AREAS.find(({ href }) => path === href || path.startsWith(`${href}/`))?.role;
}

/** For testers of every role: the only page that also survives sign-in for drivers, guides, owners and staff. */
const REPORT_BUG_PAGE = "/report-bug";

const TOURIST_PAGES: ReadonlySet<string> = new Set([
  ...["account", "book", "bookings", "cash-out", "favorites", "guides", "live", "partner", "restaurants", "stays", "tours", "updates", "wallet"].map((page) => `/dashboard/${page}`),
  "/dashboard/stays/requests",
  REPORT_BUG_PAGE,
]);

/** Tourist pages, and public guide and stay detail pages, can resume after tourist sign-in. */
export function touristReturnPath(path: string | null): string | null {
  if (path !== null && TOURIST_PAGES.has(path)) return path;
  // What was chosen on a public page (a route, a place, a boat) survives sign-in.
  if (path !== null && /^\/dashboard\/(?:book|tours)\?[A-Za-z0-9_=&%:.-]{1,300}$/.test(path)) return path;
  const touristDetail = /^\/(?:guides|resorts|dashboard\/(?:bookings|restaurants(?:\/(?:orders|events))?|stays|checkout(?:\/(?:restaurant|stay|guide))?))\/[a-z0-9]{1,128}$/;
  return path !== null && touristDetail.test(path) ? path : null;
}

/** Where this account goes after sign-in: the page it came from when its role may open it, else its home. */
export function landingPath(role: Role, returnTo: string | null): string {
  const path = touristReturnPath(returnTo);
  return path && (role === "tourist" || path === REPORT_BUG_PAGE) ? path : homeForRole(role);
}

export function allowedConsoles(role: Role) {
  return CONSOLES.filter((console) => canOpenConsole(role, console.role));
}
