export const ROLES = [
  "tourist",
  "driver",
  "guide",
  "resort",
  /** Restaurant owner (P2-12): profile, menu and, later, pre-orders and refund claims. */
  "restaurant",
  "toda_dispatcher",
  "admin",
  /** All admin rights plus the data console (browse every table, edit reference data). Granted only by a server command. */
  "super_admin",
  "lgu_viewer",
  "accountant",
] as const;
export type Role = (typeof ROLES)[number];

/** Roles served by the single mobile app. */
export const MOBILE_ROLES = ["tourist", "driver", "guide"] as const satisfies readonly Role[];
export type MobileRole = (typeof MOBILE_ROLES)[number];

/** Roles served by the single web app. */
export const WEB_ROLES = ["resort", "restaurant", "toda_dispatcher", "admin", "super_admin", "lgu_viewer", "accountant"] as const satisfies readonly Role[];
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
  | "restaurant:manage_listing"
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
  | "demo:reset"
  /** Read the activity (audit) log. */
  | "audit:view"
  /** Sales reports: booking fees collected, refunds, Kadao revenue, driver fee shares. */
  | "sales:view"
  /** Data console: browse any tenant table (sensitive fields masked; reveals are logged). */
  | "data:browse"
  /** Invite people by email to a role, revoke invites and remove roles granted by an invite. */
  | "user:invite"
  /** Data console: create, edit and delete reference data (destinations, terminals, tours, resorts, rooms, notifications). */
  | "data:edit"
  /** Draft Kadao's own fees (per service, driver share). Takes effect only once an LGU account approves. */
  | "fees:edit"
  /** LGU: approve or send back drafted Kadao fees and fare tables. */
  | "fees:approve"
  | "fares:approve";

const ADMIN_PERMISSIONS: readonly Permission[] = [
  "queue:view",
  "verification:manage",
  "fares:edit",
  "queue_rules:edit",
  "user:suspend",
  "dispute:resolve",
  "payout:manage",
  "credit:issue_promo",
  "report:view_lgu",
  "audit:view",
  "sales:view",
  "refund:process",
];

const PERMISSIONS: Record<Role, readonly Permission[]> = {
  tourist: ["booking:create", "booking:review", "booking:report"],
  driver: ["queue:check_in", "offer:respond", "trip:run", "earnings:view_own"],
  guide: ["guide:manage_availability", "offer:respond", "earnings:view_own"],
  resort: ["resort:manage_listing", "resort:request_pickup"],
  restaurant: ["restaurant:manage_listing"],
  toda_dispatcher: ["queue:view", "queue:check_in", "offer:respond_for_driver"],
  admin: ADMIN_PERMISSIONS,
  /** Only the super admin may wipe and re-seed demo data: an ordinary admin account must never erase a town. */
  super_admin: [...ADMIN_PERMISSIONS, "data:browse", "user:invite", "data:edit", "fees:edit", "demo:reset"],
  lgu_viewer: ["report:view_lgu", "fees:approve", "fares:approve"],
  accountant: ["refund:process"],
};

export const can = (role: Role, permission: Permission): boolean => PERMISSIONS[role].includes(permission);
