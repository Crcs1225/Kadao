---
name: kadao-audit
description: Find, prove and fix bugs across Kadao (rides, stays, restaurants, guides, payments, payouts, refunds, roles, settings). Use for a full audit, a bug hunt, a check before a production release, a recurring review, or when asked "is everything working" in this repo. Also use for one area, for example "audit payouts".
---

# Kadao audit

Goal: a list of real bugs, each proven by a test that failed first, then fixed. Reading gives suspects, not bugs.

## 1. Scope

- Read the newest report in `docs/test-reports/` and the open items in `docs/roadmap/launch-checklist.md`. Do not report known open items as new.
- Recurring run: start with what changed since that report (`git log --stat <its commit>..origin/sandbox`), then go through section 3 for the areas touched. Full audit: every area.
- Branch from `origin/sandbox` in a clean worktree.

## 2. Know what is real

- Rides are booked charters (`bookings.createCharter`). `bookings.createRide` is an old internal function that tests still use; behaviour proven only with it is not proven.
- Production has no payment gateway: customers pay by GCash/Maya QR and staff confirm, refund and pay out by hand. `DEMO_MODE` charges are simulated. Test money with demo mode off (see `qrTown` in `audit2026_12_10.test.ts`).
- The decisions are in comments, docs and existing tests. If an existing test says the behaviour is intended, it is not a bug: drop it, or raise it with the owner as a decision.

## 3. Questions that found bugs here

**Money**
- Does every "goes back to your GCash" or "payout sent" correspond to a person really sending it, with a reference, on a list that stays open until done?
- Follow one payment through every ending: confirmed, rejected, amount changed, booking cancelled meanwhile, confirmed hours late, account deleted. Can the money get stuck with no button to move it?
- Is the amount checked against what the staff member saw? Can anyone confirm, refund, decide or pay their own money or business?
- What if the amount is zero (no deposit, ₱0 fee, full discount)? Nothing may wait for, or be cancelled over, a payment of ₱0.
- Is every sum whole centavos? Compare prices with integer arithmetic over the whole range.

**Time**
- What happens if each step comes very late, twice, or after the other side acted? Check each scheduled job that returns early: who picks the item up again?
- A step that needs a scan or a tap by two people: what if the first happened and the second was forgotten? Is the money released some other way?
- Does anything wait forever (unpaid, accepted, in progress, requested)? Who is alerted?
- Do versions scheduled for later survive a change published today?
- Does a job that cancels or punishes still run after the visit, stay or event has begun? A payment confirmed after its order or event is over: who gets the money, and who is blamed?

**State handed over**
- When a driver, owner or request is replaced, which fields belong to the old one (arrival, payout account, linked booking, used promo)?
- Does a switch of role or a suspension drop more than it should? Can a suspended person still call for help (SOS)?
- Two buttons that do the same thing (Cancel and "driver is late", Set roles and Remove access): do both follow the same rule and the same price?
- When a booking is cancelled, what hangs on it (a pick-up, a return ride)?
- When two flows create the same thing (staff add a listing, an application is approved), does the second one find the first?
- A paper checked in one flow: is it on file for the rule in the other flow that needs it?

**People**
- Whoever must act next: are they notified at once (SOS first)? Whoever loses something: are they told?
- Can staff decide about themselves (own papers, listing, complaint, review)? Can anyone book their own listing and rate it?
- A list that waits for a check: who hears that something new is in it?
- Who gains by lying (no-show, arrived, late)? What on the server checks it?
- Deleting an account: what personal data stays in other tables?

**Screens**
- Look at them, at phone width: splash, loading, slow, offline, error, missing page, empty list. No template logo or colour may be left. To cut the connection in Playwright, close the WebSocket (`routeWebSocket`); `setOffline` leaves it open.
- Measure `scrollWidth` against the window at 390 px: hidden (`sr-only`) text inside a scrolling box widens the page unless the box is `relative`.
- Type a whole word into every field, also those inside a table row (they once lost focus after one letter), and press every button that opens a window, also after leaving the page with it open and coming back.
- Move through the app by tapping links, not only by opening URLs: the phone menu once left the Sign in page untouchable until a reload.
- Does any tourist screen show a raw date, a code instead of a name, "1 guests", or a label about what is missing?
- Is every new status, error code and required argument handled on web and phone?
- For `.take(n)`: what happens to row n + 1, especially when finished rows are never skipped?

## 4. Prove, then fix

1. Put suspects in a test file `packages/backend/convex/audit<date>.test.ts`, one behaviour per test, named as the rule that should hold.
2. Run it on the unfixed code. Check that each test fails for the reason you suspected, not a wrong name or bad setup. A suspect that passes is dropped.
3. Fix the cause in the shared helper, critical first. Rules go in `packages/core`, enforced on the server.
4. Run the whole suite. An old test that now fails is either a decision you broke (undo the fix) or a contract you changed on purpose (update it and say so).
5. New table: add it to `ALL_TABLES` in `seed.ts`, to `data.ts` (mask private fields), to the data export and account deletion in `me.ts` if it holds personal data, and edit `_generated/api.d.ts` for a new module.

## 5. Check and ship

```
npm run typecheck && npm run lint && npm test
cd apps/web && NEXT_PUBLIC_CONVEX_URL=https://example.convex.cloud npm run build
```

- Open a PR into `sandbox`. After the deploy to staging, run **Staging tests** by hand (Actions), or open the pull request into `main`, which runs them; they must pass. Look at every skipped test and say why it was skipped.
- Look at changed screens on staging, also at phone width. Cancel any test booking you made.
- Production (`sandbox` → `main`, merge commit) only when the owner says to release.

## 6. Report

Write `docs/test-reports/<date>-audit.md`: what was read, bugs by severity with their fix, suspects that were not bugs, decisions for the owner, and what was not tested. Update the checklist. Add any new kind of bug to section 3 above, so the next audit looks for it.
