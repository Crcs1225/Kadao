# Skill: add a mobile screen

1. Decide the role: `tourist`, `driver` or `guide`. Screens live in `apps/mobile/src/app/<role>/`.
2. Read the Expo SDK 58 docs for any API you use (`https://docs.expo.dev/versions/v58.0.0/`).
3. Put the screen in its feature, e.g. `apps/mobile/src/features/booking/book-ride-screen.tsx` (`export function BookRideScreen`). The route file, e.g. `apps/mobile/src/app/tourist/book-ride.tsx`, only reads route params and renders the screen. Register a title in `_layout.tsx` if needed.
4. Business logic comes from `@kadao/core`; the screen only renders and calls data functions.
5. Guard features behind `PILOT_FLAGS` / tenant flags when the roadmap says they are not in the current phase.
6. Driver screens: text-first, ≥ 48 dp targets, high contrast, no heavy images.
7. If the screen runs after booking acceptance, it must work offline (see `docs/architecture/offline.md`).
8. Add a Maestro flow under `apps/mobile/e2e/` for the task's **[auto]** TCs once Maestro is set up.
9. Check: `npm run typecheck && npm run lint`; open in Expo Go on a real Android phone.
