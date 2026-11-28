/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as bookings from "../bookings.js";
import type * as catalog from "../catalog.js";
import type * as dispatch from "../dispatch.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_booking from "../lib/booking.js";
import type * as lib_dispatch from "../lib/dispatch.js";
import type * as lib_emailSettings from "../lib/emailSettings.js";
import type * as lib_ledger from "../lib/ledger.js";
import type * as lib_tenant from "../lib/tenant.js";
import type * as lib_time from "../lib/time.js";
import type * as me from "../me.js";
import type * as notifications from "../notifications.js";
import type * as seed from "../seed.js";
import type * as users from "../users.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  bookings: typeof bookings;
  catalog: typeof catalog;
  dispatch: typeof dispatch;
  "lib/auth": typeof lib_auth;
  "lib/booking": typeof lib_booking;
  "lib/dispatch": typeof lib_dispatch;
  "lib/emailSettings": typeof lib_emailSettings;
  "lib/ledger": typeof lib_ledger;
  "lib/tenant": typeof lib_tenant;
  "lib/time": typeof lib_time;
  me: typeof me;
  notifications: typeof notifications;
  seed: typeof seed;
  users: typeof users;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
};
