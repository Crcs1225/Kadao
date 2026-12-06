# Kadao docs

Planning-phase documentation for Kadao, the local travel app (first tenant: Bolinao). Start here.

| Area | Doc | What it answers |
| --- | --- | --- |
| Product | [product/overview.md](product/overview.md) | What we are building, for whom, and why |
| Product | [product/features.md](product/features.md) | **What is built today**, by role (keep it current) |
| Product | [product/glossary.md](product/glossary.md) | TODA, arkila, tenant, rotation, tiers… |
| Product | [product/open-questions.md](product/open-questions.md) | Decisions blocked on TODA, LGU, lawyers, insurers |
| Design | [design/design-system.md](design/design-system.md) | Colors, type, tokens, components, 19 draft screens |
| Design | [design/screens.md](design/screens.md) | Each draft → route, data, task, required changes |
| Design | [design/implementation-plan.md](design/implementation-plan.md) | How the designs get built (stack, components, schedule) |
| Architecture | [architecture/overview.md](architecture/overview.md) | System shape, apps, packages, backend |
| Architecture | [architecture/data-model.md](architecture/data-model.md) | Entities, tenancy, audit, ledger |
| Architecture | [architecture/dispatch-engine.md](architecture/dispatch-engine.md) | Rotation queue and offer lifecycle |
| Architecture | [architecture/payments.md](architecture/payments.md) | Booking fee, deposit, credits, refunds |
| Architecture | [architecture/offline.md](architecture/offline.md) | No-signal trips, sync, SOS queueing |
| Architecture | [architecture/decisions/](architecture/decisions/) | ADRs (architecture decision records) |
| Security | [security/security.md](security/security.md) | Auth, authorization, secrets, threat model |
| Security | [security/privacy.md](security/privacy.md) | Personal data, retention, Data Privacy Act |
| Security | [security/incident-response.md](security/incident-response.md) | Safety and security incident handling |
| Guidelines | [guidelines/coding.md](guidelines/coding.md) | TypeScript, React, React Native, Next.js rules |
| Guidelines | [guidelines/project-structure.md](guidelines/project-structure.md) | Feature folders, package responsibilities, mobile and web practices |
| Guidelines | [guidelines/testing.md](guidelines/testing.md) | Test pyramid, acceptance test format |
| Guidelines | [guidelines/git-workflow.md](guidelines/git-workflow.md) | Branches, commits, PRs, releases |
| Skills | [skills/](skills/) | Step-by-step playbooks for humans and AI agents |
| Roadmap | [roadmap/roadmap.md](roadmap/roadmap.md) | Phases, gates, timeline |
| Roadmap | [roadmap/phase-0-demo-mvp.md](roadmap/phase-0-demo-mvp.md) | 3-week demo MVP sprint + business track |
| Roadmap | [roadmap/phase-1-pilot-mvp.md](roadmap/phase-1-pilot-mvp.md) | 〃 |
| Roadmap | [roadmap/phase-2-expand-bolinao.md](roadmap/phase-2-expand-bolinao.md) | 〃 |
| Roadmap | [roadmap/phase-3-multi-town.md](roadmap/phase-3-multi-town.md) | 〃 |
| Roadmap | [roadmap/launch-checklist.md](roadmap/launch-checklist.md) | **Before production:** domain, accounts, credentials, settings, legal, security backlog |

Test reports: [test-reports/](test-reports/).

## Status conventions

- **Proposed**: written down, not yet agreed.
- **Accepted**: agreed; build against it.
- **Blocked (external)**: waits on TODA, LGU, legal, insurer or payment provider.

Every doc has an owner and a `Last reviewed` date at the top. Docs change in the same PR as the code they describe.
