# Skill: add a web console page

1. Decide the role section: `resort`, `dispatcher`, `admin`, `lgu`, `accountant`. Pages live in `apps/web/src/app/(console)/<section>/` and stay thin; the console UI (client components, panels, hooks) lives in `apps/web/src/features/<feature>/`. Shared controls are in `src/components/ui/console-ui.tsx`, error messages in `src/lib/errors.ts`.
2. Read the Next.js 16 docs in `apps/web/node_modules/next/dist/docs/` (or root `node_modules`) for APIs you use.
3. Default to a Server Component. Load data through Convex queries with the user's session (auth checks run in the function).
4. Mutations: Server Action that **re-checks role and tenant** and calls core rules; never trust form values for money.
5. Writes to fares, fees, verification, suspensions or completed trips must create an audit entry.
6. LGU pages: read-only. No forms, no actions.
7. Accountant pages: refund requests and payment references only.
8. Add the page to `CONSOLES` in `apps/web/src/lib/consoles.ts` if it is a new section.
9. Add Playwright tests for the task's **[auto]** TCs.
10. Check: `npm run typecheck && npm run lint && npm run build`.
