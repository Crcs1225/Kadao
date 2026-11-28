# Privacy and data handling

Owner: @Marc · Status: Proposed — **needs legal review (Q10)** · Last reviewed: 2026-11-28

The Philippine Data Privacy Act of 2012 (RA 10173) and NPC rules apply. Confirm with counsel: personal information controller registration, Data Protection Officer appointment, privacy notice wording, breach notification duties.

## Personal data inventory

| Data | Who | Purpose | Visible to | Retention (proposed) |
| --- | --- | --- | --- | --- |
| Name, phone | All users | Account, contact | Self; counterpart on active booking (first name only) | Account life + 1 year |
| Emergency contacts | Tourists, drivers | SOS | Self; SOS recipients | Account life |
| Driver license, OR/CR, franchise, TODA ID | Drivers | Verification | Admin; LGU viewer if agreed | While active + 3 years |
| Guide certificate | Guides | Verification | Admin | While active + 3 years |
| Business permit | Resorts | Verification tier | Admin; LGU viewer | While active + 3 years |
| Live location | Tourist, driver | Active trip, SOS only | Counterpart, SOS contacts | 30 days, then aggregated |
| Report / incident photos | Reporter | Safety, disputes | Handlers of that report | 2 years or case closure + 1 year |
| Payment references | Tourists | Fees, refunds | Admin, accountant | 10 years (tax/accounting — confirm) |
| Reviews | Tourists | Trust | Public (first name + initial) | Until deleted by user/admin |

## Rules

- **Consent:** explicit, separate consent for location during trips and for sharing with emergency contacts.
- **Location:** collected only between trip start and end, or while SOS is active. Never in background otherwise.
- **Data subject rights:** in-app "Download my data" and "Delete my account" (with legal holds for ledger/incident records).
- **Minimization:** analytics are event counts by tenant and role; no names, phones or precise locations.
- **Processors:** list each vendor (backend, SMS, payments, error tracking) with data shared and region.
- **Breach:** follow [incident-response.md](incident-response.md); NPC notification timelines confirmed by counsel.
