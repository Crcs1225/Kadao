export const ROLES = [
  "tourist",
  "driver",
  "guide",
  "resort",
  "toda_dispatcher",
  "admin",
  "lgu_viewer",
  "accountant",
] as const;
export type Role = (typeof ROLES)[number];

/** Roles served by the single mobile app. */
export const MOBILE_ROLES = ["tourist", "driver", "guide"] as const satisfies readonly Role[];
export type MobileRole = (typeof MOBILE_ROLES)[number];

/** Roles served by the single web app. */
export const WEB_ROLES = ["resort", "toda_dispatcher", "admin", "lgu_viewer", "accountant"] as const satisfies readonly Role[];
export type WebRole = (typeof WEB_ROLES)[number];

export type Permission =
  | "booking:create"
  | "booking:review"
  | "booking:report"
  | "queue:check_in"
  | "queue:view"
  | "offer:respond"
  | "offer:respond_for_driver"
  | "trip:run"
  | "earnings:view_own"
  | "guide:manage_availability"
  | "resort:manage_listing"
  | "resort:request_pickup"
  | "verification:manage"
  | "fares:edit"
  | "queue_rules:edit"
  | "user:suspend"
  | "dispute:resolve"
  | "payout:manage"
  | "refund:process"
  | "credit:issue_promo"
  | "report:view_lgu"
  /** Wipe and re-seed demo data (only where the deployment allows it). */
  | "demo:reset";

const PERMISSIONS: Record<Role, readonly Permission[]> = {
  tourist: ["booking:create", "booking:review", "booking:report"],
  driver: ["queue:check_in", "offer:respond", "trip:run", "earnings:view_own"],
  guide: ["guide:manage_availability", "offer:respond", "earnings:view_own"],
  resort: ["resort:manage_listing", "resort:request_pickup"],
  toda_dispatcher: ["queue:view", "queue:check_in", "offer:respond_for_driver"],
  admin: [
    "queue:view",
    "verification:manage",
    "fares:edit",
    "queue_rules:edit",
    "user:suspend",
    "dispute:resolve",
    "payout:manage",
    "credit:issue_promo",
    "report:view_lgu",
    "demo:reset",
  ],
  lgu_viewer: ["report:view_lgu"],
  accountant: ["refund:process"],
};

export const can = (role: Role, permission: Permission): boolean => PERMISSIONS[role].includes(permission);
