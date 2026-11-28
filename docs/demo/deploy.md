# Hosted demo: deploy steps (D-13)

Puts the demo online for presenting to TODA, the LGU and partners: backend on Convex cloud, web consoles on Vercel, Android preview APK through EAS. This is **the demo deployment**, not production (see the [launch checklist](../roadmap/launch-checklist.md) for that).

You need: a Convex account, a Vercel account, an Expo account (all free tiers), and the Resend API key. Do these steps yourself, or sign in and ask the agent to run them; secrets go through the secure prompt, never chat.

## 1. Backend (Convex cloud)

```sh
cd packages/backend
npx convex login                       # once, opens the browser
npx convex deploy                      # first run creates the project; note the URL (https://….convex.cloud)
```

Set the demo settings **before** the first deploy. Without `DEMO_MODE=true`, a cloud deploy stops with "Email sign-in is not configured" until the email settings exist (that guard protects production). `--prod` targets the cloud deployment `convex deploy` uses:

```sh
npx convex env set DEMO_MODE true --prod                                    # demo only: "Reset demo data", and lets the demo run without a domain
npx convex env set SITE_URL https://<your-vercel-app>.vercel.app --prod
npx convex deploy
npx convex run seed:run --prod
npx convex run seed:demoAccounts --prod
```

**No domain yet (the current plan):** that is enough. The apps detect that email is not set up and hide "Create account" and "Forgot password"; every demo flow uses the username accounts.

**Once the domain is verified in Resend**, turn email sign-up on:

```sh
npx convex env set RESEND_API_KEY re_... --prod
npx convex env set AUTH_EMAIL_FROM "Kadao <hello@<your-domain>>" --prod
npx convex deploy
```

## 2. Web consoles (Vercel)

1. Import the repository in Vercel, root directory `apps/web` (framework: Next.js; install command `npm install` at the repo root is detected through workspaces).
2. Environment variables:
   - `NEXT_PUBLIC_CONVEX_URL` = the Convex URL from step 1
   - `NEXT_PUBLIC_DEMO_LOGINS` = `true` (shows the demo buttons; **never** on the real launch)
3. Deploy, then put the Vercel URL into `SITE_URL` (step 1) if it changed.

## 3. Android preview APK (EAS)

```sh
cd apps/mobile
npx eas login
npx eas init                                         # links the project, adds the projectId to app.json
npx eas env:create --environment preview --name EXPO_PUBLIC_CONVEX_URL --value https://….convex.cloud
npx eas build --profile preview --platform android   # ~15 min; gives a download link and QR for the APK
```

Share the APK link with the demo phones (allow "install unknown apps"). Expo Go also works for quick tries but cannot open the `kadao://` email links.

## 4. Before each presentation

1. Admin console → **Demo data → Reset demo data** (< 1 s).
2. On each phone, sign in again if the app shows a stale screen.
3. Follow the [demo script](script.md).

## Sign-in rate limit

Each account allows 5 quick password attempts, then 1 per minute (successful sign-ins count). Sign each demo phone in once and stay signed in; do not switch accounts back and forth during the demo.
