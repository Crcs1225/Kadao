# 0008 Shared helpers, one town check, the stay rules apart

Status: Accepted · 2026-12-11 · Follows [0007](0007-deep-modules.md)

## Context

The 2026-12-11 review (`codebase-design`) found knowledge repeated across the backend and apps:
seven files with their own "notify about a booking" helper, nine with their own peso text, about 90
hand-written "same town" checks, the first town's name written out in ten places, the same "saving…"
code in many screens, and `resorts.ts` at 1,000 lines mixing listings, stays, rooms, reviews and photos.

## Decision

- `notifyBooking(ctx, tenantId, profileId, title, body, email?)` in `lib/notifications.ts` is the one way to tell someone about a booking; nobody is told when there is nobody (a place without an owner).
- Pesos are written by `formatPeso` / `formatPesoExact` (core money.ts); a full refund by `refundSentence` (lib/gateway.ts).
- `requireInTown(doc, me, code)` / `inTown` in `lib/town.ts`: another town's record looks the same as no record. New code uses it; the remaining hand-written comparisons are moved when touched.
- `DEFAULT_TENANT` (core) and `TENANT` (web `lib/tenant.ts`) name the first town. Bolinao's own places (trip code prefix, landmarks) stay data about Bolinao.
- `useSubmit(describe)` (`@kadao/ui/use-submit`): one saving state for both apps (`useAction` on the web wraps it).
- The stay rules and views (`lib/stays.ts`) are apart from the public functions (`resorts.ts`); function names, and so the apps, are unchanged.

## Kept on purpose

TODA leftovers that still serve records: the role id `toda_dispatcher` (staff accounts store it; renaming needs a data migration on production), the `fareTables` table and the cash-fare ride path (rides booked before 2026-12-07 and their receipts). They are labelled "Dispatcher" and "Older fares" everywhere people see them.
