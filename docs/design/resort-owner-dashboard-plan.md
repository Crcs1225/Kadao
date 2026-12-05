# Resort owner dashboard implementation plan

Superdesign project `f2afe678-7351-438d-8382-fba85977df3b`, draft `ec7aff9d-528f-41b3-86fd-653ff0d40420`. Verified against the Superdesign CLI export of draft version v1. The screenshot shows the upper dashboard; the export also includes bookings, pickups, reviews, and a footer. Target the owner workspace at `/resort` and its child routes.

## 1. Resort workspace shell

- In `apps/web/src/components/console/console-shell.tsx`, select a resort shell for the existing resort role and routes. Keep the existing role and suspension checks at the route and query boundaries.
- Build the desktop sidebar with `AppIcon`, `SidebarGroup`, Lucide icons, and the existing route definitions in `apps/web/src/lib/consoles.ts`. Use the blue active row with white text. Share the same links with `NavDrawer` on mobile. Group Dashboard, My Listing, Rooms & Rates, Bookings and Calendar under Menu, then Guests & Reviews and Driver Requests under Operations, and Reports and Settings under System.
- Connect Driver Requests to the existing pickup area and Reports to the existing takings section. Use explicit links or dedicated sections with stable anchors. Settings opens account settings. Give Support an existing, verified help destination before rendering it.
- Add an opaque white sticky header with the actual resort name and permit badge on the left. On the right, link the bell and live unread count to `/resort/updates`, and show the owner name and avatar or initials. Reuse the existing account link and sign-out confirmation. If the header needs a new query, keep it to a small owner-scoped resort summary so child pages do not fetch the full dashboard just for the header.

## 2. Verification banner

- Keep the banner in `apps/web/src/features/resorts/resort-overview.tsx`. Use the shared dashboard card, `Pill`, and console button styles. Show Active for a verified permit, Pending for a permit under review, and specific copy for expired or missing permits when those facts are available.
- Calculate days to expiry using calendar dates in Manila. Test expiry today and missing expiry. Link Update Permit directly to the permit section of `/resort/listing`.
- Use Manage Bookings as the primary action until an owner-created booking workflow exists. Adding that workflow requires validating room availability, guardrails for overlapping reservations, and a clear payment policy for manually entered bookings.

## 3. Metrics and booking board

- Reuse `DashboardMetric`, `DashboardColumns`, and the business `ListCard`. Introduce a shared shadcn-style `Progress` component for occupancy with an accessible label and value. Clamp the value to 0–100, handle zero rooms, and keep the reserved-room count visible beside it.
- Match the four compact metric cards. Keep occupancy tonight, confirmed bookings this month, guest rating, and the currently supported released-deposit figure. A monthly revenue card requires a month-scoped aggregate and an explicit definition of what is included. Add comparison badges only when a matching prior period is available.
- Present a seven-day booking board with blue booked tiles, lilac pending tiles, and neutral empty tiles. Include both counts on mixed days. Label zero-demand days “No bookings” unless inventory data confirms availability. Link the board to the full calendar and keep the existing inventory card beside it on desktop.

## 4. Below the booking board

- Match the recent bookings table using the shared console table and status pill. Show guest, stay dates, room, total, and status. Reuse the booking page's status filter or add a filter over the displayed rows and label its scope. Wire Download Report only to an owner-scoped export with a matching date range and filter.
- Add the Inventory card's Add Room Type action as a link to the existing room editor. Use the existing per-room nightly rate and availability data.
- Keep driver pickups and guest reviews on the overview. Send pickup edits and confirmations through the existing booking workflow where supported. Link Reply to the existing review management flow. Display only fields returned to the current owner.
- Add the compact footer using Kadao branding. Show any LGU approval claim only when backed by a verified status.

## 5. Verification

- Run web type checking and, if the query changes, backend tests. Use an owner account to verify data isolation, direct navigation to child routes, unread notifications, and sign-out.
- Compare the rendered dashboard with the draft at desktop and mobile widths. Check keyboard navigation, the mobile drawer, sticky header, verification actions, occupancy at 0% and 100%, and wrapping for long property or room names.
- Verify the board with confirmed and pending stays, including both on the same day. Verify the inventory against room counts and blocked dates.
