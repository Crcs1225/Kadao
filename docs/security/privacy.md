# Privacy and data handling

Owner: @Marc · Status: Proposed — **needs legal review (Q10)** · Last reviewed: 2026-12-16

The Philippine Data Privacy Act of 2012 (RA 10173) and NPC rules apply. Confirm with counsel: personal information controller registration, Data Protection Officer appointment, privacy notice wording, breach notification duties.

## Personal data inventory

| Data | Who | Purpose | Visible to | Retention (proposed) |
| --- | --- | --- | --- | --- |
| Name, phone | All users | Account, contact | Self; counterpart on active booking: first name, and on a ride the mobile number while the ride is accepted or under way (decided 2026-12-08, so driver and tourist can call or text) | Account life + 1 year |
| Booking chat messages | Tourist and the driver, resort or restaurant of one booking | Coordinate that booking (decided 2026-12-09) | The two people of that booking; Kadao staff only after a report (each look in the audit log) | 90 days (daily job); a chat closes about a day after the booking ends |
| Push token | People who use the phone app | Phone alerts for their notices | Kadao only (sent to Expo to deliver) | Until sign-out or the app is uninstalled |
| Emergency contacts | Tourists, drivers | SOS | Self; SOS recipients | Account life |
| Driver payout account (GCash, Maya or bank) | Drivers | Weekly pay | Self (last 4 digits); admins who pay drivers; hidden in the data console | While active; on past payments 10 years (confirm) |
| Mobile number and notice text, sent by SMS (an SOS text has the person's name and mobile number) | People without the phone app; admins | Ride updates, SOS alerts | Semaphore (SMS provider), once switched on | Per the provider; confirm before switching it on |
| Email address and notice text, sent by email (an SOS notice has the person's name and mobile number) | People without the phone app; staff | Booking news, staff alerts | Resend (email provider); the address is hidden in the data console | Sent emails are deleted from Kadao after 7 days (daily job); per the provider on its side |
| Rides kept on the phone for no signal: names, phone numbers, plate, places, trip code (passenger only), the emergency contact, and steps and SOS not sent yet | Tourists, drivers | Run a trip and ask for help without signal | The person on that phone (encrypted phone storage) | Until signed out; steps and SOS until the server answered |
| License and OR/CR numbers and expiry dates | Drivers | Verification | Admin; hidden in the data console | While active + 3 years |
| Guide certificate | Guides | Verification | Admin | While active + 3 years |
| Business permit | Resorts | Verification tier | Admin; LGU viewer | While active + 3 years |
| Photos of papers in an application (license, OR/CR, certificate, permit) and its answers | People who apply to work with Kadao | Verification | Admins only, through links that expire | Deleted 30 days after it was declined (daily job), at once when withdrawn or the account is deleted; approved: while active + 3 years |
| Live trip location | Tourist, driver | Active trip only (on the driver's phone also with the screen off, with Android's "sharing your location" notice, decided 2026-12-08) | Counterpart of that trip | Deleted when the trip ends, or within 15 minutes of going stale |
| SOS location | Tourist | SOS | SOS recipients, LGU, admin | 30 days |
| Report / incident photos | Reporter | Safety, disputes | Handlers of that report | 2 years or case closure + 1 year |
| Problem report: what happened, steps, expected result, phone model, app version, up to 3 screenshots | Testers (any signed-in account) | Find and fix faults in Kadao, answer the tester | The tester; admins, screenshots through links that expire (masked in the data console) | 180 days after it is marked Fixed or Won't fix (daily job), at once when the account is deleted |
| Refund claim photos | Customer, restaurant | Claims (P2-14) | Customer, that restaurant, admin | Deleted 1 year after the claim ended (daily job); never while open or escalated. The claim and money records stay |
| Files of permits, clearances and Kadao Trusted papers | Resorts, restaurants, guides, drivers | Verification | The partner; admins, through links that expire | Replaced file deleted at once; the file of an expired paper 60 days after its date (daily job). For permits the expiry date stays on record |
| Payment references (and QR payment screenshots) | Tourists | Fees, refunds, confirming QR payments | Admin, accountant | 10 years (tax/accounting — confirm) |
| Free-listing inquiry: name, mobile, dates, guests, message | Anyone who sends one, with consent | Pass it to that resort or restaurant | That business; admins | 180 days; at once when the sender deletes their account |
| Saved ride: places, date and time | Tourists | Remind them when a ride can be booked | The tourist; admins see it in the data console and as totals | 7 days after the reminder, at most 90 days; deleted with the account |
| Access request: name, mobile, email, business, message | People who want to work with Kadao | Call them back | Admins | 90 days after it is closed; spam 30 days |
| Listing views, contact taps and visits from shared links (random id and source only; the website asks first, the app counts without asking and the privacy policy says so) | Visitors | Show businesses how people found them | Totals only | 180 days |
| Bot check: IP address and technical details of the browser or phone | Anyone who sends a guarded form or signs in with a Kadao password, once switched on | Keep bots out (SEC-01) | Cloudflare. Kadao keeps only a hash of the phone, email or username | Kadao: used at once, at most about an hour; per the provider on its side |
| Reviews | Tourists | Trust | Public (first name + initial) | Until deleted by user/admin; when the account is deleted the photos go and the stars and words stay, without the name |

## Rules

- **Consent:** explicit, separate consent for location during trips and for sharing with emergency contacts.
- **Location:** collected only between trip start and end, or while SOS is active. Never in background otherwise.
- **Data subject rights:** in-app "Download my data" (built: a JSON file on the web account page; shared as text from the phone Profile) and "Delete my account" (built: web account page and phone Profile). What each table gives and loses is set in `lib/personalRecords.ts`; the periods in this table are in `RETENTION_DAYS` (core). The download has everything the person wrote and the records about them, without other people's details. Deletion erases name, mobile, photo, birthday, address, emergency contact, favourites, notifications, inquiries, review photos, saved rides and applications, and unlinks the sign-in; bookings, payments, ledger and incident records stay, anonymised, as legal holds. Cash-out records still keep the payout name and number (waiting for the accountant, 2026-12-25). It is refused while a booking, order, claim or cash-out is under way or credit is left (cash it out first). Staff, driver, guide and business accounts are closed by Kadao on request. A Clerk sign-in is deleted at Clerk too when the deployment has `CLERK_SECRET_KEY`; a legacy email sign-in stays but no longer opens the old data.
- **Minimization:** analytics are event counts by tenant and role; no names, phones or precise locations.
- **Processors:** list each vendor (backend, SMS, payments, error tracking) with data shared and region.
- **Breach:** follow [incident-response.md](incident-response.md); NPC notification timelines confirmed by counsel.
