# Skill: security review checklist

Run on any change touching auth, roles, Convex auth helpers, payments, ledger, documents, location, or personal data.

**Authorization**
- [ ] Server-side check of role **and** tenant for every new read and write
- [ ] Public Convex function derives caller from `ctx.auth` and checks tenant + role; allow and deny test added
- [ ] No new public function exposes another user's data by a client-supplied id
- [ ] LGU viewer still read-only; accountant still limited to refunds

**Money**
- [ ] Amounts recomputed on the server from versioned settings
- [ ] Integer centavos; no floats
- [ ] Ledger changes are new entries only; no UPDATE/DELETE
- [ ] Webhooks verified and idempotent

**Data**
- [ ] No PII in logs, analytics, URLs or error messages
- [ ] Files in Convex storage, served only via signed URLs from authorized queries
- [ ] Location collected only during active trip / SOS
- [ ] Audit entry for changes to fares, fees, verification, suspensions, completed trips

**Secrets and deps**
- [ ] No secrets in code or the mobile bundle
- [ ] `npm audit --omit=dev` reviewed for new packages

**Abuse**
- [ ] Rate limits on new public endpoints
- [ ] What happens if a modified client calls this directly?
