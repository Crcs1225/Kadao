# 0001. Monorepo with npm workspaces + Turborepo

Date: 2026-11-28 · Status: Accepted

## Context
Mobile and web share domain rules (pricing, queue, tiers, roles). A small team needs one place to change a rule and see every consumer break.

## Decision
- Single repo, npm workspaces (`apps/*`, `packages/*`), Turborepo for task orchestration and caching.
- npm only; no pnpm or yarn. `package-lock.json` is committed.
- Internal packages are consumed as TypeScript source (`"main": "./src/index.ts"`); Next uses `transpilePackages`, Metro resolves workspaces natively.

## Consequences
- One install, one lockfile, one CI pipeline.
- Hoisted `node_modules` keeps Metro happy; we must keep React versions identical across mobile and web.
- Mobile dependencies must be added with `npx expo install` from `apps/mobile` to stay SDK-compatible.
