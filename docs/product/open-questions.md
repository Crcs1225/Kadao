# Open questions

Owner: @Marc · Last reviewed: 2026-11-30

Each question blocks specific roadmap tasks. Close a question by recording the answer, the source (meeting, document, ordinance number) and the date, then update `BOLINAO_PILOT` or the relevant doc.

| # | Question | Ask | Blocks | Status |
| --- | --- | --- | --- | --- |
| Q1 | Will TODA join, and how do app bookings enter the physical line? | TODA officers | B-02, P1 all | Open |
| Q2 | Booking fee amount and driver/platform split (example ₱10 = ₱5/₱5) | TODA → LGU | B-02, P1-05 | Open |
| Q3 | TODA fare per destination | TODA | B-03, P1-04 | Open |
| Q4 | Free skips per driver per day | TODA | P1-06 | Open |
| Q5 | Tour cutoff time, overtime rate, return fee for far spots | TODA | P1-12 | Open |
| Q6 | Which ordinance/approval covers fares, fees and the platform? | LGU | B-03, launch | Open |
| Q7 | Passenger accident insurance required/available? | LGU, TODA, insurer | Launch | Open |
| Q8 | Online payment route for booking fee (GCash / Maya / aggregator) | Payment providers | B-05, P1-05 | Open |
| Q9 | Are manual refunds of our own fees outside e-money regulation? Can credit expire? | Lawyer | P1-15 | Open |
| Q10 | Data Privacy Act duties: registration with NPC, DPO, consent wording | Lawyer | B-04, launch | Open |
| Q11 | How are unpermitted resorts shown? Grace period for owners? | LGU, tourism office | P1-13 | Open |
| Q12 | Pilot terminal, 3 spots, 2–3 resorts | TODA, LGU, resorts | B-06 | Open |
| Q13 | Monthly running costs (for break-even) | Internal | Gate 1 | Open |
| Q14 | Driver payout schedule (weekly? via GCash?) | Drivers | P1-16 | **Decided 2026-12-09:** weekly. A pay week runs Monday to Sunday (Manila); Kadao pays it on the Monday after, to the driver's own GCash, Maya or bank account (or cash). A changed account waits 48 hours. |
| Q15 | Tourist no-show waiting period and deposit/fee terms | TODA | P1-09 | Open. **Decided in part 2026-12-01 (owner):** a late driver (15 min travel + 10 min grace, tenant settings) lets the tourist rebook or cancel for credit; a driver with 3 unanswered offers in a row is checked out; a no-show refunds the paid way back as credit. Values to confirm with TODA. |
| Q16 | Can private rooms be listed? | LGU, tourism office | Phase 2 | Open |
| Q17 | Are motorbike drivers allowed, under which rules? | TODA, LGU | Phase 2 | Open |
| Q18 | Can Kadao take full restaurant meal payments? **Recommendation (2026-11-29): never hold meal money.** Use a gateway's marketplace split payments (PayMongo or Xendit): only Kadao has the gateway account, each restaurant is a sub-account paid out to its own GCash, Maya or bank account; refunds go back to the original payment method; Kadao credit pays only Kadao's fee (see Phase 2 "Money flow"). To confirm: lawyer (BSP operator-of-payment-system and e-money rules if Kadao ever holds merchant money; Internet Transactions Act duties), tax adviser (restaurant invoices the food, Kadao its fee; BIR RR 16-2023 withholding on payouts, who withholds), gateways (sub-accounts for small restaurants, GCash/Maya payouts, hold-until-served, fees, refund time), restaurants (agreement: no-show, refunds and deductions, payout schedule). **Update 2026-11-30 (owner):** the real gateway is the last step before the demo; the candidate is **GanapPay** (to check: split payments or sub-accounts per business, hold-until-served, GCash/Maya payouts, refunds to the original method). Until then the mock gateway stays. | Lawyer, tax adviser, GanapPay (PayMongo/Xendit as fallback), restaurants | P2-13 | Decided in part: gateway chosen last, GanapPay candidate |
| Q19 | Kadao Business price: is ₱200/month right for Bolinao restaurants, resorts and transients? Should hotels and larger resorts pay more (for example ₱500)? Founding-partner price lock? Ask 5–10 businesses before launch. | Businesses, internal | P2-16, P2-19 | Open |
| Q20 | CRM data sharing: consent wording for sharing a tourist's contact with a business, opt-in for promos, data-sharing clause in the business contract (with Q10). | Lawyer | P2-17, P2-19 | Open |
| Q21 | BIR invoicing for subscriptions, booking fees and commissions; when Kadao must register for VAT (threshold); withholding by businesses on fees paid to Kadao. | Tax adviser | P2-16 | Open |
| Q22 | Stay deposit cancellations: when a guest cancels after paying the online deposit, how much is refunded and by whom? Each place's own policy, or a Kadao default (for example full refund 7+ days before check-in)? Until decided, guests cannot cancel a paid stay themselves; the place handles it. **Decision 2026-11-30 (owner):** the deposit goes back to the guest only when the guest requests a refund and the Kadao admin accepts it after checking. Built 2026-11-30: the deposit is held until the stay is completed; the guest asks from My stays, the admin approves (full refund, stay cancelled) or rejects with a reason in Refunds → Stay deposits. Built 2026-12-01: the admin can also approve part of the deposit (the rest goes to the place, Kadao keeps its fee). | Resorts, lawyer | P2-04 | Decided and built |
| Q23 | Restaurant delivery: liability for the rider and food safety, delivery-area limits, and whether Kadao should ever dispatch TODA drivers for food delivery. Today the restaurant delivers with its own rider and sets its own fee. | Restaurants, TODA, lawyer | P2-13 | Open |
| Q24 | Event-place deposits: should event inquiries take a deposit online through the gateway split (like pre-orders), and what cancellation rules apply? Today an inquiry is free and the place replies with its own terms. **Decision 2026-11-30 (owner):** yes, accepted events take an online deposit through the gateway, with Kadao's fee on top (like pre-orders). Built 2026-12-01 on the demo gateway: the place sets the deposit when accepting, the customer pays it with Kadao's booking fee, it is held until the place marks the event done (or two days after), then released. Cancellation rules still to set: until then, after paying only the place can cancel, and the customer gets everything back. | Restaurants, gateways | P2-16 | Decided and built (cancellation rules open) |
