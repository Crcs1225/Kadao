# Partner growth: leads, invites, verification and traffic proof

Owner: @Marc · Status: Accepted (agreed 2026-12-14) · Builds on: free listings and listing leads (#142), access requests (#140)

Kadao lists local businesses for free first, sends them tourists, proves it with numbers, and then signs
them as partners. This file is the spec for that loop. Terms: [glossary](../product/glossary.md) (free
listing, listing lead, partner sign-up).

Decisions (2026-12-14):
- Email goes through **Resend** (already used), not Cloudflare. Free plan: 3,000 a month, 100 a day. Kadao
  counts its own emails and watches the limits.
- An invite either **claims an existing listing** or **creates a new one**; the partner cannot change which
  business it is. Guides always get their own profile.
- Partner sign-up is quick (name, password, mobile); papers come after, in a "Get verified" checklist.
- Two trust levels: **Verified** (blue badge, required papers) and **Kadao Trusted** (gold badge, Verified
  plus 2 extra papers). Small eateries may use a barangay business clearance instead of the mayor's permit.
- Boats are Verified with any one of: MARINA certificate, PCG safety inspection certificate, LGU boat
  registration (to confirm with the PCG station / tourism office).
- Customer shares are tagged (`utm_source=tourist_share`) and carry the sharer's `ref` code when signed in.
- Partners see their own traffic only once they own their profile (account or signed agreement).
- Free-listing inquiries are emailed to the business automatically, inside a daily email budget.

## Task list

| ID | Task | Batch | Status |
| --- | --- | --- | --- |
| G-01 | Share button with UTM and customer `ref` code | A | Done |
| G-02 | Free-listing inquiry form, business email, admin follow-up | A | Done |
| G-03 | Access request statuses: Spam, automatic moves | A | Done |
| G-04 | Email monitoring and daily/monthly budget on Platform Health | A | Done |
| G-05 | Invites tied to a business, Kadao's invite email, partner sign-up page | B | Done |
| G-06 | "Get verified" checklist, Verified badge, barangay clearance | B | Done |
| G-07 | "Traffic we send" table and one-page report per business | B | Done |
| G-08 | Kadao Trusted level, extra papers, "Recommended by Kadao" | C | Done |
| G-09 | Partner traffic card and monthly email | C | Done |
| G-10 | "Did you stay?" follow-up to tourists | C | Done |
| G-11 | Public blog: stories about Bolinao, tags, featured and newest, admin editor | D | Done |
| G-12 | Staff manage listings by hand: add, edit, delete free listings; link, invite or remove an owner | D | Done |
| G-13 | Free listings for guides and drivers without an account | D | Done |

## G-01 Share button with UTM and customer `ref` code

**AC**
- A Share button on every resort, restaurant, guide, tour and spot page (website and app). Phones open the
  share sheet; computers copy the link.
- The link carries `utm_source=tourist_share` and `utm_medium=share_sheet` or `copy_link`.
- A signed-in customer's link also carries `ref=<code>`: a short, stable, non-guessable code per account,
  never the account id, name or phone.
- A visit with a `ref` is counted as a share lead for that listing and credited to the sharer; the sharer
  never sees who opened it.
- Admin Listing Leads shows shares per listing and the top sharers (by code and first name).

**TC**
- TC-G-01-01 [auto] Given a signed-in customer, then the shared link has `utm_source=tourist_share` and their
  `ref` code; given a guest, then no `ref`.
- TC-G-01-02 [auto] Given an unknown or malformed `ref`, then the visit is counted without a sharer.
- TC-G-01-03 [auto] Given the same visitor opens the same shared link twice in a day, then it counts once.

## G-02 Free-listing inquiry form, business email, admin follow-up

**AC**
- Free listings show "Ask Kadao to contact them for you": name, PH mobile, dates (stays) or date and time
  (restaurants), guests, message, and a required consent: "Kadao may share these details with <business>."
- Free listings get an optional **business email** in the Data Console.
- If the business has an email and the budget allows, Kadao emails the inquiry to the business at once and
  marks it **Sent to business**. Otherwise it waits on the admin page with "Mark sent" (forwarded by hand).
- Limits (settings): inquiry emails at most 40 a day for the town, 5 a day per business (the rest go in one
  end-of-day summary), 1 inquiry per mobile per business a day, 3 per mobile a day; a hidden spam field.
- Admin statuses: New → Sent to business → Booked (nights and amount optional) / Didn't book / Spam.
- Booked inquiries and their amounts count in the business's traffic (G-07).
- The tourist sees "Sent. Expect <business> to message or call you." Their details are kept 180 days.

**TC**
- TC-G-02-01 [auto] Given no consent tick, then the inquiry is refused.
- TC-G-02-02 [auto] Given the daily inquiry email budget is used up, then the inquiry is saved as New and no
  email is sent.
- TC-G-02-03 [auto] Given a sixth inquiry for one business in a day, then it is not emailed at once but is
  in that day's summary.
- TC-G-02-04 [auto] Given a partner listing (has an owner), then the form is not offered and the mutation
  refuses it.
- TC-G-02-05 [auto] Only admins list and update inquiries.

## G-03 Access request statuses: Spam, automatic moves

**AC**
- New status **Spam**: hidden from New; later requests from the same phone or email go straight to Spam
  without notifying admins; Spam is deleted after 30 days.
- Automatic moves: invite sent → Invited (the invite is linked to the request); invite accepted → Account
  made; invite expired → Called back with the note "Invite expired"; invite email bounced → flag on the
  request.
- Called back, Declined and Spam stay manual.

**TC**
- TC-G-03-01 [auto] Given a phone marked Spam, when it sends again, then nothing new is kept (the earlier request stays
  Spam, so resending cannot fill the day's cap) and no admin is notified.
- TC-G-03-02 [auto] Given an invite linked to a request is accepted, then the request is Account made.
- TC-G-03-03 [auto] Given the linked invite expires, then the request is Called back with "Invite expired".

**Someone who already has an account** (2026-12-26): a new or called-back request shows the town's accounts with the same
mobile number or email. The number is only typed by the person, so it is a hint: after calling, the super admin gives that
account the role, which closes the request. A new driver or guide gets a notice that opens their form.

- TC-G-03-04 [auto] Given an account with the request's number or email, then admins see it; only a super admin can give the role.
- TC-G-03-05 [auto] Given a new driver or guide role without checked papers, then the notice names the buttons and opens the form.

## G-04 Email monitoring and budget

**AC**
- Every email Kadao hands to Resend is counted per day and month, by kind (invite, code, notice, inquiry,
  report).
- Platform Health shows: Resend configured (key, sender, site URL), sent today / daily limit, sent this
  month / monthly limit, inquiry emails today / their budget, failures and bounces, the last 20 emails.
- Limits are settings (default 100 a day, 3,000 a month). Super admins get a notice and an email at 80 % and
  100 % of either limit, once per period.
- At the limit, invites and sign-in codes still go; notices and inquiry emails wait (notices stay in Updates,
  inquiries on the admin page).
- Delivery and bounce status come from the Resend webhook when it is set up.

**TC**
- TC-G-04-01 [auto] Given 80 of 100 emails sent today, then super admins are warned once.
- TC-G-04-02 [auto] Given the daily limit is reached, then a notice email is skipped and a sign-in code is
  still sent.

## G-05 Invites tied to a business, Kadao's invite email, partner sign-up page

**AC**
- The admin invites by email with a role and either an existing listing to claim or a new business name
  (guides and drivers: their own profile). An access request can be the starting point (pre-filled).
- Kadao sends its own invite email through Resend ("<business> is on Kadao. You're invited as its owner.");
  Clerk does not send its own.
- The invite link opens a partner sign-up page showing the business, its type and the role, locked. The
  account must use the invited email (password or Google on that address). The partner adds name, password
  and mobile only.
- On finishing, the account becomes the listing's owner (claim) or a new hidden listing is created; free
  listing leads history stays with it; the listing becomes Partner.
- Only an admin can move a partner to another business.

**TC**
- TC-G-05-01 [auto] Given an invite to claim a listing that already has an owner, then the invite is refused.
- TC-G-05-02 [auto] Given the invite is accepted with another email, then no business is attached.
- TC-G-05-03 [auto] Given an accepted claim invite, then the listing's owner is the new account and its leads
  remain.

## G-06 "Get verified" checklist, Verified badge

**AC**
- Partner dashboards show a checklist of required items per type:
  - Resort: business permit (with expiry), payout account, 1 room with a rate.
  - Restaurant: business permit **or** barangay business clearance (with expiry), payout account, 5 menu items.
  - Guide: LGU tour guide certificate (number, expiry), rates.
  - Driver: license and OR/CR (with expiry), plate, seats. Boat: one of MARINA certificate, PCG safety
    inspection certificate or LGU boat registration, plus ID.
- Papers go to the admin Applications/review page; approval sets **Verified** (blue badge).
- Changed 2026-12-17: Verified is only a badge for stays, restaurants and guides. Without their papers they are
  listed and take online bookings, orders, event deposits and tours. An admin still approves every application, and
  a listing needs an owner account to be booked. Drivers and boats are still approved on their papers.
- A guide's certificate is optional. Tourists never see "certified" (decided 2026-12-17); a checked, valid one counts toward
  Kadao Trusted. A new certificate does not take the guide offline.
- Guides, stays and restaurants can apply without papers. A permit date without the permit itself does not count.
- A required paper's expiry drops the partner back to Pending; reminder 30 days before.

**TC**
- TC-G-06-01 [auto] Given a restaurant with only a barangay clearance approved, then it is Verified.
- TC-G-06-02 [auto] Given a required paper expires, then the partner is Pending, loses the badge and
  still takes online bookings.
- TC-G-06-03 [auto] Given no paper at all, then a stay, a restaurant, an event place and a guide can be booked.

## G-07 "Traffic we send" and the one-page report

**AC**
- Admin table, one row per business, guide and driver: page views, visitors, sources, contact taps, inquiries
  sent, bookings and their value, customer shares, change from the previous period. Drivers: rides and
  earnings.
- CSV export, and a printable one-page report per business and period.
- Reads stay bounded (daily rollups, not raw rows).

**TC**
- TC-G-07-01 [auto] Given leads, inquiries and bookings in a period, then the row totals match.

## G-08 Kadao Trusted

**AC**
- Trusted = Verified + at least 2 approved extra papers with valid expiry:
  - Resort: DOT accreditation, DTI/SEC, BIR 2303, fire safety certificate, sanitary permit.
  - Restaurant: sanitary permit, DTI/SEC, BIR 2303, fire safety certificate.
  - Guide: DOT accreditation, first aid/CPR, NBI clearance.
  - Driver/boat: NBI or police clearance, MARINA papers, first aid certificate.
- Gold badge, first in lists, "Recommended by Kadao" spots on the home and Discover pages.
- Falls back to Verified automatically when below 2; reminder 30 days before an expiry.

## G-09 Partner traffic card and monthly email

**AC**
- Partners (with an owner account or a signed agreement) see their own numbers only on their dashboard.
- On the 1st, a short email: last month's visitors, inquiries and bookings. Inside the email budget (G-04).

## G-10 "Did you stay?"

**AC**
- A day after an inquiry's dates, the tourist gets an Updates notice "Did you stay at <business>?". Yes marks
  the inquiry Booked (unconfirmed by admin until reviewed); No marks Didn't book.

## G-11 Public blog (decided 2026-12-14)

Stories (trivia, history, places, food, stays, tips) that bring search and social traffic to kadao.app.

**AC**
- `/blog` lists published posts: up to 3 Featured on top, then Newest; tag chips filter the list (`/blog?tag=`,
  any letter case) and show how many posts each tag has. `/blog/<slug>` shows the post, its sources and 3 related
  posts. Both are server-rendered, in the sitemap, with share previews and BlogPosting data.
- Starting tags: Trivia, History, Places, Food, Stays, Tips. Admins may add more; tags added before are offered again.
- Admins with `content:edit` write posts on `/admin/blog`: title, web address, summary, text in a small format
  (headings, lists, bold, links), tags, Featured, cover photo with a description, sources. A post is a draft until
  published; drafts never show in public. Links in posts go only to Kadao pages or https sites.
- Photos inside the text (decided 2026-12-14): "Add photo" uploads up to 12 photos per post (JPG, PNG, WebP, 5 MB) and
  places each at the cursor with a caption; only the editor's own uploads are accepted, never outside image links. A
  photo taken out of the text, or the whole post deleted, deletes its file. The editor has a toolbar (heading, bold,
  lists, link, photo), clear messages naming the field to fix, a cover preview, and asks before leaving unsaved changes.
- Public pages update within about 5 minutes of a change (cached).
- First posts are written from checkable facts with sources and loaded as drafts (`blog:importDrafts`); an admin
  checks and publishes them.

**TC**
- Core: slugs, tags, safe links (no `javascript:`, `//`, `/\`), text format, summary, reading time.
- Backend: drafts hidden, featured kept out of Newest, tag filter, related posts; tourists and bad input refused;
  slug taken; import skips existing slugs.
- Web: the text renders without raw HTML and external links open in a new tab.

## G-12 Listings managed by staff (decided 2026-12-15)

On the admin Resorts and Restaurants pages (`listingAdmin.ts`, `features/admin/listing-admin.tsx`):

- The super admin adds a stay or restaurant as a free listing (no owner), and edits any listing's name, type, description, address, map pin and contacts. Names are unique per kind in the town; contacts pass the same checks as the free-listing import.
- A filter shows All, Free listings or Has owner; each row has a Free listing or Has owner badge.
- Admins who verify partners link an owner's existing account (email or username): it gets the owner role. One resort and one restaurant per owner.
- With no account yet, the super admin follows "Invite them by email" to the Users page with the listing already chosen (G-05).
- The super admin removes an owner: the listing is a free listing again, the owner's payout account and papers are removed, and they lose the owner role if it was their only listing of the kind. Refused while there are open stay requests, unfinished confirmed stays, guest pick-ups not finished, stay refund requests or restaurant refund claims not decided, orders under way, event inquiries or upcoming accepted events, held or unpaid payments, or refunds owed to Kadao. Changing the owner takes the old one off the same way.
- The super admin deletes a free listing that nothing uses (rooms, bookings, pick-ups, menu, orders, events, riders, claims, payments, payouts, charges, strikes).
- While an invite for a listing is open, nobody else is linked to it and it is not deleted (the invitee's sign-up would fail): revoke the invite first.

## G-13 Free-listed guides and drivers

Decided 2026-12-17. The super admin lists a person who has no Kadao account, from Admin → Guides or Drivers → Free listings.

- The person must have agreed to be listed; staff tick it before saving. Deleting the listing deletes the photo and contacts.
- **Guides** show their own contacts on the Guides page. An LGU certificate is optional and only for staff; tourists do not see it.
- **Drivers** show a short name, vehicle and seats, never their number. "Ask for a ride" goes to Listing inquiries (kind Ride); staff call the driver and answer the tourist. No Kadao fare, online payment, trip code or tracking.
- TC-G-13-01 [auto] The public list never holds a driver's contacts or full name.
- TC-G-13-02 [auto] A ride request reaches staff with the driver's number, and an admin is told.
- TC-G-13-03 [auto] The public list never shows a guide's certificate.
