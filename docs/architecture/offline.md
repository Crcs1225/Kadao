# Offline and low-signal behavior

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28

Some tourist spots have no signal. A booked trip must still start, run and end.

## Principles

1. **Book online, run offline.** Booking and payment require a connection. Everything after acceptance must work without one.
2. **Events, not state.** The phone records immutable events (`trip_started`, `stop_reached`, `overtime_confirmed`, `trip_ended`, `sos_triggered`) with a `client_event_id` (UUID) and device time.
3. **Server reconciles.** The sync endpoint is idempotent; duplicate `client_event_id`s are ignored. Server stores both device time and receive time.

## What is cached on accept

| Data | Tourist phone | Driver phone |
| --- | --- | --- |
| Itinerary (stops, order, cutoff) | ✓ | ✓ |
| Fare, fee, total, overtime rate | ✓ | ✓ |
| Trip code + signed QR payload | ✓ (shows it) | ✓ (verifies it) |
| Other party's name, photo, plate | ✓ | ✓ |
| Emergency numbers, clinics, responders | ✓ (always, bundled) | ✓ (always, bundled) |

## Trip code verification offline

- At acceptance the server issues a trip code and an HMAC-signed payload `{booking_id, trip_code, driver_id, valid_until}`.
- The driver app verifies the tourist's QR against the payload it already holds (no network needed).
- Manual fallback: driver types the 6-character trip code.

## Sync queue

- Stored in SQLite (`expo-sqlite`) on device, FIFO, retried with backoff when connectivity returns.
- SOS events jump the queue and are retried every 10 s; SMS fallback to emergency contacts via the OS share/SMS intent if no data after 60 s.
- Conflicts: server wins on booking state; trip events are merged by `occurred_at`. If a booking was cancelled server-side while a trip ran offline, flag for admin review.

## Low-data mode (driver app)

- No images in offer cards; text only.
- Realtime subscription limited to the driver's own offers and queue position.
- Target: driver app uses < 20 MB/day on a typical pilot day.
