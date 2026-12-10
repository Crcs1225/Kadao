# 0007. Shared knowledge lives in deep modules

Date: 2026-12-10 · Status: **Accepted**

## Context
The phone app and the website grew their own copies of the same knowledge. Copies drifted, and drift became bugs:

- The cash a driver collects was worked out in five places. The phone's copy forgot agreed extras, and the server then refused to end the trip.
- 254 error sentences were kept twice; 41 differed, and the phone had lost the ones that use details.
- The food cart had two limits (50 and 20 of a dish). Manila time was written three times, the safe-retry hook twice.

We use the words of the `codebase-design` skill: a **module** is deep when much behaviour sits behind a small **interface**; a **seam** is real only when something varies across it.

## Decision
When both apps, or an app and the server, need the same knowledge, it gets one module with a small interface. Each side keeps at most a thin **adapter** for what really differs.

| Knowledge | Module | Interface | What varies (adapters) |
| --- | --- | --- | --- |
| What an error means to a person | `core/errors.ts` | `describeError(data)` | Unwrapping the client's errors: `errorText` (web), `errorMessage` (phone) |
| Local days and hours | `core/manila.ts` | `manilaDate`, `manilaHour`, `manilaAt`, `addDays`, `clockLabel` | Whose clock is "now" |
| Food cart rules | `core/cart.ts` | `parseCart`, `setCartLine` and three questions about a cart | Storage: the browser, the phone's secure store |
| Applying to work with Kadao | `core/partners.ts` | `PARTNER_FORMS`, `checkPartnerForm` | How questions are drawn |
| Retrying a payment safely | `ui/use-keyed-mutation.ts` | `useKeyedMutation(ref)` | Nothing |
| Cash to collect | backend `cashFor` | `trip.cashDue`, which is what `endTrip` expects back | Nothing: apps show it, they never add it up |
| Telling a person something | backend `addNotification` | who, title, body (and the booking it is about) | In the app, push or SMS: decided inside |

Amounts of money are decided by the server and shown by the apps.

Tests sit at these interfaces. Tests of the old copies were deleted, not kept beside the new ones.

## Consequences
- A new error code needs one sentence, and one test fails until it has it.
- A sentence must be true for whoever reads it and name no page of either app.
- `packages/core` stays pure: the clock and storage are passed in or stay in the adapters.

## Looked at and left
- **"Busy and error" state in forms** (about 30 phone screens, 35 web files). One `useSubmit` hook would be deeper, but changing every form at once risks more than it gives. Use one hook when a form is touched; the web admin has `useAction`.
- **The same-town check** (`row.tenantId !== me.tenantId`, 48 places). It matters for safety once there is a second town. Put loading a row and checking its town behind one function before that town opens.
- **`driverHome`, `bookings.ts`, `resorts.ts`** are long but used through small interfaces. Length alone is not a reason to split them.
