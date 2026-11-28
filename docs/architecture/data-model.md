# Data model

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28

Every table has `id uuid`, `tenant_id uuid not null`, `created_at`, `updated_at` unless noted. Money columns are `bigint` centavos.

## Entities

```
tenants ─┬─ terminals ─── queue_entries (driver, rotation, position, checked_in_at)
         ├─ destinations ─ fare_table_versions ─ fare_entries
         ├─ tenant_settings_versions (fees, queue rules, tour rules)
         ├─ users ─┬─ user_roles (role, status, approved_by)
         │         ├─ drivers (toda_member_no, vehicle, plate, status)
         │         ├─ guides (certificate, services)              [Phase 2]
         │         └─ emergency_contacts
         ├─ documents (owner, type, file, expires_on, verified_by, status)
         ├─ resorts ─ rooms ─ room_availability
         │         └─ business_permits (status, expires_on)
         ├─ bookings ─┬─ booking_stops (ordered spots for tours)
         │            ├─ offers (driver, rotation, sent_at, expires_at, response)
         │            ├─ trips (driver, trip_code, started_at, ended_at)
         │            ├─ trip_events (client_event_id, type, payload, occurred_at)
         │            ├─ payments (provider, reference, amount, status)
         │            └─ reviews (only when booking.status = completed)
         ├─ ledger_entries (user, kind, amount, refs)   append-only
         ├─ refund_requests (user, amount, reason, status, payment_ref)
         ├─ payouts (driver, period, amount, reference)
         ├─ reports / incidents (reporter, subject, photos, severity, status)
         ├─ suspensions (user, reason, from, until, lifted_by)
         └─ audit_log (actor, action, entity, before, after, at)   append-only
```

## Tenancy

- `tenantId` on every document, enforced in every public Convex function via `requireTenant` (no client-side table access).
- Cross-tenant work only in internal functions (crons, scheduled jobs, platform admin), never from clients.
- A user may belong to one tenant in Phase 1. Multi-tenant users (e.g. a regional admin) are Phase 3.

## Versioned configuration

`fare_table_versions` and `tenant_settings_versions` are **immutable once approved**.

| Column | Notes |
| --- | --- |
| `version` | Monotonic per tenant |
| `effective_from` | Tenant-local date |
| `lgu_approval_ref` | Null = draft, never in force |
| `approved_by`, `approved_at` | Admin who recorded approval |

Bookings store `fare_table_version` and `settings_version` used for their quote, so a past trip can always be explained.

## Booking state machine

```
pending_payment ──paid──► offering ──accepted──► accepted ──start──► in_progress ──end──► completed
       │                     │  ▲                    │                    │
       │ timeout/cancel      │  └─decline/timeout────┘ driver cancels     │
       ▼                     ▼                       (Phase 1: re-offer)  ▼
   cancelled            cancelled (no driver)                         no_show
```

Transitions happen only in server functions; each writes a `booking_events` row.

## Append-only tables

`ledger_entries`, `audit_log`, `trip_events`, `booking_events`: no `UPDATE` or `DELETE` grants for any role. Corrections are new compensating entries.

## Document expiry

`documents.expires_on` drives:
- reminder notifications at 30, 7 and 1 day before expiry;
- automatic status `expired` → driver stops receiving offers / resort drops to `pending` tier.
