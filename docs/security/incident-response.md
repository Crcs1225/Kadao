# Incident response

Owner: @Marc · Status: Proposed · Last reviewed: 2026-11-28

Two kinds of incidents: **safety** (accident, harassment, theft during a trip) and **security** (data breach, account takeover, payment fraud).

## Safety incidents

| Step | Who | Action |
| --- | --- | --- |
| 1 | Tourist / driver | SOS (shares live location with emergency contacts, shows responders/clinics) or incident form with photos |
| 2 | System | Serious category → driver/guide **auto-suspended pending review**; admin and TODA notified |
| 3 | Admin + TODA | Contact both parties within 24 h; collect statements |
| 4 | Admin | Decide: reinstate, warn, suspend for period, remove; record reason |
| 5 | Admin | Insurance claim support where coverage is confirmed (Q7) |
| 6 | LGU viewer | Sees incident summary (no unnecessary personal data) |

Emergency numbers bundled in the app and printed at the terminal. Fill in local numbers (MDRRMO, PNP Bolinao, rural health unit, nearest hospital) in task B-06.

## Security incidents

| Severity | Example | Response time |
| --- | --- | --- |
| SEV1 | Data breach, payment compromise, service down during pilot hours | Immediately; owner on call |
| SEV2 | Single account takeover, refund fraud pattern | Same day |
| SEV3 | Vulnerability report without exploitation | Within 3 days |

1. **Contain:** revoke keys/sessions, disable affected feature flag.
2. **Assess:** what data, how many users, since when.
3. **Notify:** affected users and NPC as required by law (confirm timelines with counsel).
4. **Fix and verify:** patch, add regression test.
5. **Post-mortem:** blameless write-up in `docs/postmortems/YYYY-MM-DD-title.md` within 5 days.
