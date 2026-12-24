# Deepening plan (December 2026)

Decisions from the architecture review of 2026-12-25, agreed one idea at a time. Built on 2026-12-25; the payout name and number of cash-outs (1.3) still wait for the accountant.

## 1. One list for a person's data (agreed 2026-12-25)

**Problem:** the download, account deletion, retention jobs, demo reset and privacy text each keep their own idea of which tables hold personal data, and they have drifted apart.

1. One list has an entry for every table: whether it holds personal data, what the download gives, what account deletion does, how long it is kept, and whether "Reset demo data" clears it. A table without an entry fails the checks.
2. **Download my data:** everything the person wrote, records about them, and their work records (driver, guide, owner). Other people's private details and internal security fields stay out.
3. **Account deletion:** what identifies the person goes, the rest stays.
   - Reviews keep stars and text, and lose their photos.
   - Inquiries sent to places are deleted.
   - Cash-out requests keep amount and date, and lose the payout name and number. **Waits for the accountant:** confirm these need not be kept.
   - Trip reports and refund cases stay, and the delete page says so.
4. Retention periods do not change; they move into the list.
5. "Reset demo data" clears demo activity and keeps sign-ins, blog posts and email limits.
6. The privacy and delete pages match the list, and a test checks the periods they state.

Build order: (a) the list, its checks and the demo reset; (b) customer download, account deletion and page text; (c) partner download.

## 2. One set of booking status words (agreed 2026-12-25)

Customer words, the same in the bookings list, web pages and phone app:

| Situation | Words |
|---|---|
| Order or guide tour accepted | Confirmed |
| Order or guide tour finished | Done |
| Customer never came for an order | Not picked up (pickup), No-show (the rest) |
| Order refused | Declined · refunded |
| Order not answered in time | Not answered · refunded |
| Event accepted | Accepted (a deposit may still be due) |
| Ride | Finding a driver, Driver assigned, On the trip, Done |

- Partner screens use the same list, with their own words where it is their turn ("Waiting for you").
- A cancelled order says who cancelled: the customer, the restaurant or Kadao.
- Guest pick-ups say "Driver assigned" until the trip starts, then "On the way".
- The words live in `packages/core`; each screen only picks colours. A check makes sure every status has English and Filipino words.

Build order: one PR. How bookings work does not change.

Note: orders get a new "cancelled by" field, saved from now on. Older orders without a clear record just say "Cancelled".

## 3. One process for partner papers (agreed 2026-12-25)

Resort permits, restaurant permits and Kadao Trusted papers share one process: submit, decide, remind, delete.

- Latest expiry date: 3 years ahead for permits, 5 for Trusted papers.
- The owner is reminded 30, 7 and 1 days before, and told on expiry. Admins are told on expiry too.
- The file of an expired paper is deleted after 60 days. For permits the expiry date stays on record.
- "Permit accepted" for a resort speaks of the Verified badge, no longer of online booking (no permit is needed for that since 2026-12-17).
- Driver papers stay separate: staff record them, and an expired one stops offers.

Build order: one PR. Papers stay stored where they are.

## 4. One way to upload photos (agreed 2026-12-25)

- The website and app shrink every photo and remove hidden details (such as where it was taken) before sending it.
- People can choose a photo of up to 15 MB; what is sent stays under 5 MB. This includes trip safety reports, stay reviews and visitor photos (900 KB before).
- Documents (permits, papers) keep their full size, up to 10 MB. The phone app sends their photos as JPEG, so an admin can open them in any browser.
- Every photo goes through the media module: one check, one receipt, one cleanup of unused files.
- Older phone apps keep working until people update. Stored photos are not cleaned; that would be separate work.

Build order: (a) the shared upload and its use on the website; (b) the phone app.

## 5. Partner cancellations (agreed 2026-12-25, small version)

- `partnerLetDown` also writes the activity log, for cancellations and unanswered requests, so no booking kind can miss it (events did). An event inquiry nobody answered is closed the morning after its date.
- One reason rule for all four booking kinds: 3 to 300 characters (events allowed 500).
- **Not done on purpose:** one full cancellation process for stays, tours, events and orders. They already share the customer notice and the strike; the rest differs for good reasons (pick-up ride, guide's day, delivery rider).

Build order: one PR.

## Order of work (proposed)

1. Personal data (1): list and demo reset; customer side; partner side
2. Photos (4): website; phone app
3. Partner cancellations (5)
4. Partner papers (3)
5. Status words (2)
