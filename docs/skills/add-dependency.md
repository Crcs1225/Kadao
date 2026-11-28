# Skill: add a dependency

npm only (ADR 0001).

| Target | Command (from repo root unless noted) |
| --- | --- |
| Mobile | `cd apps/mobile && npx expo install <pkg>` |
| Web | `npm install <pkg> -w @kadao/web` |
| Core | Avoid. Core should have no runtime dependencies. Dev-only: `npm install -D <pkg> -w @kadao/core` |
| Root tooling | `npm install -D <pkg>` |
| Internal package | Add `"@kadao/<name>": "*"` to the consumer's `dependencies`, then `npm install` |

Before adding: is it maintained, licensed MIT/Apache/BSD, small, and does it work in React Native if used on mobile? Run `npm audit --omit=dev` after. Commit `package-lock.json`.
