# 0010 One answer per rule: listings, food orders, admin search, the driver's day

Status: Accepted · 2026-12-25 · Follows [0009](0009-payables-and-reliability.md)

## Context

On 2026-12-25 an admin searched for a restaurant that was on the public site and got "no restaurants". The admin list
matched only the ten records it had loaded. The review that followed (`codebase-design`) found the same rule answered in
several places: six more admin lists searched one page at a time; "can a customer see and book this?" was decided apart by
each public page; fourteen files looked up the owner's restaurant; eight paths ended a food order, each with its own
steps; and the website and the phone each held the driver's papers message and extra-time forms, which had drifted.

## Decision

- **`lib/openToCustomers.ts`**: `shownToCustomers` and `takesBookings` for a restaurant, resort or guide. A suspended
  owner's restaurant **stays visible with ordering off** (decided 2026-12-25).
- **`lib/ownRestaurant.ts`**: the signed-in owner's restaurant.
- **`lib/endOrder.ts`**: every way a pre-order ends. One call moves the money, sets the status, switches the rider link
  off, tells both sides and records a strike when the restaurant let the customer down. Ways to end differ per kind of
  booking, so this stays inside food orders; there is still no shared cancellation process.
- **`lib/adminPages.ts` `adminListPage`**: one page of a searchable admin list. A search reads 250 records per request
  and returns every match among them; the page keeps asking until the list ends. No list has a cut-off after which a
  match is silently missing. New admin lists with a search use it.
- **`packages/core` `driverDay.ts`**: the papers message, the steps and words of asking for overtime or extras, and the
  amount. Texts pass through a translate function, so the phone shows Filipino. The apps only draw them.
- The `admin.ts` aliases that 0009 kept for the rollout are removed.

## Consequences

- A search page can hold more rows than a plain page (every match of the 250 read).
- An empty page with `isDone: false` is normal while a search goes on; show "Searching…", not "no matches".
- The driver may change a request for extra time while the passenger has not answered, on the website as on the phone.
- A new way to end a food order is one more `OrderEnding`; the type checker asks for its money and its words.
