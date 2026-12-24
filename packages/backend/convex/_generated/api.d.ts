/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accountRequests from "../accountRequests.js";
import type * as activity from "../activity.js";
import type * as admin from "../admin.js";
import type * as adminAnalytics from "../adminAnalytics.js";
import type * as adminDrivers from "../adminDrivers.js";
import type * as adminPartners from "../adminPartners.js";
import type * as adminReports from "../adminReports.js";
import type * as adminUsers from "../adminUsers.js";
import type * as auth from "../auth.js";
import type * as blog from "../blog.js";
import type * as bookings from "../bookings.js";
import type * as botCheck from "../botCheck.js";
import type * as bugReports from "../bugReports.js";
import type * as businessDashboard from "../businessDashboard.js";
import type * as catalog from "../catalog.js";
import type * as charterExtras from "../charterExtras.js";
import type * as chat from "../chat.js";
import type * as checkIns from "../checkIns.js";
import type * as crons from "../crons.js";
import type * as data from "../data.js";
import type * as dispatch from "../dispatch.js";
import type * as driverPapers from "../driverPapers.js";
import type * as driverSettlements from "../driverSettlements.js";
import type * as email from "../email.js";
import type * as emailHealth from "../emailHealth.js";
import type * as favorites from "../favorites.js";
import type * as fees from "../fees.js";
import type * as freeListingImport from "../freeListingImport.js";
import type * as freePeople from "../freePeople.js";
import type * as guideFees from "../guideFees.js";
import type * as guides from "../guides.js";
import type * as http from "../http.js";
import type * as lgu from "../lgu.js";
import type * as lib_activityLabels from "../lib/activityLabels.js";
import type * as lib_adminPages from "../lib/adminPages.js";
import type * as lib_audit from "../lib/audit.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_authEnvironment from "../lib/authEnvironment.js";
import type * as lib_booking from "../lib/booking.js";
import type * as lib_bookingRules from "../lib/bookingRules.js";
import type * as lib_botPass from "../lib/botPass.js";
import type * as lib_bugReports from "../lib/bugReports.js";
import type * as lib_dailyCounter from "../lib/dailyCounter.js";
import type * as lib_deadlines from "../lib/deadlines.js";
import type * as lib_dispatch from "../lib/dispatch.js";
import type * as lib_driverDetails from "../lib/driverDetails.js";
import type * as lib_driverPhoto from "../lib/driverPhoto.js";
import type * as lib_emailBudget from "../lib/emailBudget.js";
import type * as lib_emailSettings from "../lib/emailSettings.js";
import type * as lib_emailTemplate from "../lib/emailTemplate.js";
import type * as lib_gateway from "../lib/gateway.js";
import type * as lib_idempotency from "../lib/idempotency.js";
import type * as lib_images from "../lib/images.js";
import type * as lib_inviteBusiness from "../lib/inviteBusiness.js";
import type * as lib_leadInvites from "../lib/leadInvites.js";
import type * as lib_ledger from "../lib/ledger.js";
import type * as lib_manualPayment from "../lib/manualPayment.js";
import type * as lib_notifications from "../lib/notifications.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_papers from "../lib/papers.js";
import type * as lib_payableKinds from "../lib/payableKinds.js";
import type * as lib_payables from "../lib/payables.js";
import type * as lib_payoutAccount from "../lib/payoutAccount.js";
import type * as lib_personalDetails from "../lib/personalDetails.js";
import type * as lib_personalRecords from "../lib/personalRecords.js";
import type * as lib_privateMedia from "../lib/privateMedia.js";
import type * as lib_refundTransfer from "../lib/refundTransfer.js";
import type * as lib_reliability from "../lib/reliability.js";
import type * as lib_resortPickup from "../lib/resortPickup.js";
import type * as lib_rideRoutes from "../lib/rideRoutes.js";
import type * as lib_routes from "../lib/routes.js";
import type * as lib_spotPhotos from "../lib/spotPhotos.js";
import type * as lib_stayInventory from "../lib/stayInventory.js";
import type * as lib_stays from "../lib/stays.js";
import type * as lib_tableRules from "../lib/tableRules.js";
import type * as lib_tenant from "../lib/tenant.js";
import type * as lib_time from "../lib/time.js";
import type * as lib_town from "../lib/town.js";
import type * as lib_traffic from "../lib/traffic.js";
import type * as lib_trust from "../lib/trust.js";
import type * as lib_usernameAccount from "../lib/usernameAccount.js";
import type * as listingAdmin from "../listingAdmin.js";
import type * as listingInquiries from "../listingInquiries.js";
import type * as listingLeads from "../listingLeads.js";
import type * as live from "../live.js";
import type * as maintenance from "../maintenance.js";
import type * as manualPayments from "../manualPayments.js";
import type * as me from "../me.js";
import type * as media from "../media.js";
import type * as myBookings from "../myBookings.js";
import type * as notifications from "../notifications.js";
import type * as opsWatch from "../opsWatch.js";
import type * as partnerLeads from "../partnerLeads.js";
import type * as partners from "../partners.js";
import type * as payouts from "../payouts.js";
import type * as placeNames from "../placeNames.js";
import type * as push from "../push.js";
import type * as receipts from "../receipts.js";
import type * as refundTransfers from "../refundTransfers.js";
import type * as refunds from "../refunds.js";
import type * as reliability from "../reliability.js";
import type * as resortCalendar from "../resortCalendar.js";
import type * as resortPermits from "../resortPermits.js";
import type * as resortReviews from "../resortReviews.js";
import type * as resorts from "../resorts.js";
import type * as restaurantClaims from "../restaurantClaims.js";
import type * as restaurantEvents from "../restaurantEvents.js";
import type * as restaurantOrders from "../restaurantOrders.js";
import type * as restaurantPermits from "../restaurantPermits.js";
import type * as restaurants from "../restaurants.js";
import type * as reviewAccounts from "../reviewAccounts.js";
import type * as reviews from "../reviews.js";
import type * as rideRates from "../rideRates.js";
import type * as rideRequests from "../rideRequests.js";
import type * as safety from "../safety.js";
import type * as sales from "../sales.js";
import type * as seed from "../seed.js";
import type * as seo from "../seo.js";
import type * as serviceWaitlist from "../serviceWaitlist.js";
import type * as shares from "../shares.js";
import type * as sms from "../sms.js";
import type * as spotPhotoImages from "../spotPhotoImages.js";
import type * as stayRefunds from "../stayRefunds.js";
import type * as touristDrivers from "../touristDrivers.js";
import type * as tours from "../tours.js";
import type * as traffic from "../traffic.js";
import type * as tripSync from "../tripSync.js";
import type * as trust from "../trust.js";
import type * as users from "../users.js";
import type * as verification from "../verification.js";
import type * as weekendGuide from "../weekendGuide.js";
import type * as weeklyReport from "../weeklyReport.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accountRequests: typeof accountRequests;
  activity: typeof activity;
  admin: typeof admin;
  adminAnalytics: typeof adminAnalytics;
  adminDrivers: typeof adminDrivers;
  adminPartners: typeof adminPartners;
  adminReports: typeof adminReports;
  adminUsers: typeof adminUsers;
  auth: typeof auth;
  blog: typeof blog;
  bookings: typeof bookings;
  botCheck: typeof botCheck;
  bugReports: typeof bugReports;
  businessDashboard: typeof businessDashboard;
  catalog: typeof catalog;
  charterExtras: typeof charterExtras;
  chat: typeof chat;
  checkIns: typeof checkIns;
  crons: typeof crons;
  data: typeof data;
  dispatch: typeof dispatch;
  driverPapers: typeof driverPapers;
  driverSettlements: typeof driverSettlements;
  email: typeof email;
  emailHealth: typeof emailHealth;
  favorites: typeof favorites;
  fees: typeof fees;
  freeListingImport: typeof freeListingImport;
  freePeople: typeof freePeople;
  guideFees: typeof guideFees;
  guides: typeof guides;
  http: typeof http;
  lgu: typeof lgu;
  "lib/activityLabels": typeof lib_activityLabels;
  "lib/adminPages": typeof lib_adminPages;
  "lib/audit": typeof lib_audit;
  "lib/auth": typeof lib_auth;
  "lib/authEnvironment": typeof lib_authEnvironment;
  "lib/booking": typeof lib_booking;
  "lib/bookingRules": typeof lib_bookingRules;
  "lib/botPass": typeof lib_botPass;
  "lib/bugReports": typeof lib_bugReports;
  "lib/dailyCounter": typeof lib_dailyCounter;
  "lib/deadlines": typeof lib_deadlines;
  "lib/dispatch": typeof lib_dispatch;
  "lib/driverDetails": typeof lib_driverDetails;
  "lib/driverPhoto": typeof lib_driverPhoto;
  "lib/emailBudget": typeof lib_emailBudget;
  "lib/emailSettings": typeof lib_emailSettings;
  "lib/emailTemplate": typeof lib_emailTemplate;
  "lib/gateway": typeof lib_gateway;
  "lib/idempotency": typeof lib_idempotency;
  "lib/images": typeof lib_images;
  "lib/inviteBusiness": typeof lib_inviteBusiness;
  "lib/leadInvites": typeof lib_leadInvites;
  "lib/ledger": typeof lib_ledger;
  "lib/manualPayment": typeof lib_manualPayment;
  "lib/notifications": typeof lib_notifications;
  "lib/notify": typeof lib_notify;
  "lib/papers": typeof lib_papers;
  "lib/payableKinds": typeof lib_payableKinds;
  "lib/payables": typeof lib_payables;
  "lib/payoutAccount": typeof lib_payoutAccount;
  "lib/personalDetails": typeof lib_personalDetails;
  "lib/personalRecords": typeof lib_personalRecords;
  "lib/privateMedia": typeof lib_privateMedia;
  "lib/refundTransfer": typeof lib_refundTransfer;
  "lib/reliability": typeof lib_reliability;
  "lib/resortPickup": typeof lib_resortPickup;
  "lib/rideRoutes": typeof lib_rideRoutes;
  "lib/routes": typeof lib_routes;
  "lib/spotPhotos": typeof lib_spotPhotos;
  "lib/stayInventory": typeof lib_stayInventory;
  "lib/stays": typeof lib_stays;
  "lib/tableRules": typeof lib_tableRules;
  "lib/tenant": typeof lib_tenant;
  "lib/time": typeof lib_time;
  "lib/town": typeof lib_town;
  "lib/traffic": typeof lib_traffic;
  "lib/trust": typeof lib_trust;
  "lib/usernameAccount": typeof lib_usernameAccount;
  listingAdmin: typeof listingAdmin;
  listingInquiries: typeof listingInquiries;
  listingLeads: typeof listingLeads;
  live: typeof live;
  maintenance: typeof maintenance;
  manualPayments: typeof manualPayments;
  me: typeof me;
  media: typeof media;
  myBookings: typeof myBookings;
  notifications: typeof notifications;
  opsWatch: typeof opsWatch;
  partnerLeads: typeof partnerLeads;
  partners: typeof partners;
  payouts: typeof payouts;
  placeNames: typeof placeNames;
  push: typeof push;
  receipts: typeof receipts;
  refundTransfers: typeof refundTransfers;
  refunds: typeof refunds;
  reliability: typeof reliability;
  resortCalendar: typeof resortCalendar;
  resortPermits: typeof resortPermits;
  resortReviews: typeof resortReviews;
  resorts: typeof resorts;
  restaurantClaims: typeof restaurantClaims;
  restaurantEvents: typeof restaurantEvents;
  restaurantOrders: typeof restaurantOrders;
  restaurantPermits: typeof restaurantPermits;
  restaurants: typeof restaurants;
  reviewAccounts: typeof reviewAccounts;
  reviews: typeof reviews;
  rideRates: typeof rideRates;
  rideRequests: typeof rideRequests;
  safety: typeof safety;
  sales: typeof sales;
  seed: typeof seed;
  seo: typeof seo;
  serviceWaitlist: typeof serviceWaitlist;
  shares: typeof shares;
  sms: typeof sms;
  spotPhotoImages: typeof spotPhotoImages;
  stayRefunds: typeof stayRefunds;
  touristDrivers: typeof touristDrivers;
  tours: typeof tours;
  traffic: typeof traffic;
  tripSync: typeof tripSync;
  trust: typeof trust;
  users: typeof users;
  verification: typeof verification;
  weekendGuide: typeof weekendGuide;
  weeklyReport: typeof weeklyReport;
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
