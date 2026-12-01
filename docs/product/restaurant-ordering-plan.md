# Restaurant directory and ordering plan

**Status (2026-11-30):** phases 1 and 2 are built. Services settings (pre-orders with dine-in, pickup or delivery; event place with capacity), directory search and filters, the one-restaurant cart (kept through sign-in), fulfillment at checkout (delivery fee to the restaurant), event inquiries and the seed are done. Weekly opening hours (2026-12-01) and event deposits (Q24) are built. Still open from phase 1: per-restaurant lead time and capacity limits; event space photos. Phase 3 (live gateway, webhooks) waits for Q18. See Q22 to Q24.

Use the existing restaurant listing, menu, owner console, and admin approval work on `feat/restaurants` as the baseline. Keep the public directory and customer dashboard on the same query and components.

## Phase 1. Discovery and restaurant settings

- Add Restaurants to the public header and the customer dashboard navigation. Public visitors can browse and retain their restaurant context when signing in. Signed-in tourists can reach restaurant details, their cart, and their order history from the dashboard.
- List approved Bolinao restaurants with cursor pagination. Search name and cuisine and filter by service, fulfillment method, and availability. Each profile shows opening hours, photos, menu categories, prices, portion sizes, and supported services.
- Let owners independently enable meal preorders and event-space inquiries. For meal preorders, let them enable pickup, dine-in, and delivery and set lead time, hours, and capacity. Delivery also needs a service area and fee. Event settings include space photos, capacity, dates, and inquiry instructions.

## Phase 2. Cart and demo orders

- Use one restaurant per cart. Validate that items are current, available, and from that restaurant, and calculate the price on the server. Preserve the cart through sign-in and snapshot item names, amounts, quantities, and the Kadao fee at submission.
- Collect time and guest count for dine-in, collection time for pickup, and delivery time and address for delivery. Reject expired or unavailable slots and show the price breakdown before confirmation.
- Keep event-space requests in a separate flow with date, time, guest count, and a message. They have an inquiry status and owner response workflow.
- Seed approved Bolinao restaurant profiles, food and drink menus, fulfillment settings, an example cart, example orders, and an event inquiry in demo environments.

## Phase 3. Live payments and operations

- Enforce admin approval and payment onboarding before accepting paid orders. Use verified provider webhooks to advance payment state and make checkout and notifications idempotent.
- Send meal proceeds to the restaurant through the gateway and record Kadao's fee separately. Apply Kadao credit only to its fee. Process meal refunds through the original payment method.
- Give owners an order queue with acceptance, preparation, ready, served or delivered, and no-show states. Document cancellation and refund rules for each state.
- Verify tenant isolation, sign-in return, concurrent capacity, stale prices, fulfillment validation, and webhook retry handling with fixtures and tests.
