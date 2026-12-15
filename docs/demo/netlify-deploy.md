# Deploy Kadao web to Netlify

The web app is an npm workspace in this repository. Netlify's maintained Next.js adapter is detected automatically; do not add or pin the legacy `@netlify/plugin-nextjs` plugin.

## Connect the repository

1. In Netlify, import the Kadao Git repository and choose the `main` branch.
2. Set **Package directory** to `apps/web`. Leave **Base directory** empty so dependencies are installed from the repository root. Netlify reads `apps/web/netlify.toml` and runs `npm run build -w @kadao/web -- --webpack`; its publish directory is `apps/web/.next` relative to the root.
3. Set the environment variables below before building. Choose Node.js 22 (also configured in `netlify.toml`).

## Automatic production releases

Create a Netlify build hook for `main` and save its URL in the GitHub repository's Actions secret `NETLIFY_BUILD_HOOK`. Save a deploy key scoped to the production Convex deployment in the Actions secret `CONVEX_DEPLOY_KEY`. Save the **dev** Convex deployment's deploy key (starts with `dev:`; Convex dashboard, dev deployment, Settings) in `CONVEX_DEV_DEPLOY_KEY`: pushes to `sandbox` deploy it (staging, see [git workflow](../guidelines/git-workflow.md)).

The CI workflow checks each push to `main`, deploys production Convex, then sends the checked commit SHA to Netlify. Netlify skips automatic Git-triggered production builds and checks that the build hook's commit matches the checkout. If another commit lands before Netlify checks out the requested release, that build fails and the newer commit gets its own release after CI passes. Pull request previews still use the regular Webpack build.

The release asks Netlify for a build without its cache, because npm can crash while updating the packages Netlify kept (`The "from" argument must be of type string`, 2026-12-15). Pull request previews still use the cache: if one fails with that message, open the deploy in Netlify and choose **Retry → Clear cache and retry**.

To retry a production release, rerun the GitHub Actions workflow for the current commit on `main`. Check GitHub Actions for the Convex release, then check Netlify for web build and publish status.

After deployment, CI waits for the expected commit in the live `/healthz` response and checks public routes and anonymous redirects. The **Production health** workflow repeats these read-only checks every six hours. Run the same checks locally with `node apps/web/scripts/production-smoke.mjs`. Set the GitHub Actions variable `KADAO_REQUIRE_PILOT_READY=true` once Bolinao's settings, fares, and terminal are live to make missing setup fail the checks.

## Environment variables

Set these in Netlify's project settings, including the appropriate deploy contexts:

- `NEXT_PUBLIC_CONVEX_URL`: the HTTPS URL of the intended Convex cloud deployment, for example `https://your-deployment.convex.cloud`. Do not use `localhost` or `127.0.0.1`: they refer to each visitor's own device. Use an isolated backend for previews if preview data must not touch production.
- `NEXT_PUBLIC_SITE_URL`: `https://kadao.app` for production. Configure preview contexts separately if canonical metadata should use a preview URL.
- `NEXT_PUBLIC_DEMO_LOGINS`: `false` for production. Never expose demo accounts or seed commands in a real launch.

Convex authentication and email links also require the backend's own production `SITE_URL` to match the final public origin. Configure auth signing keys, email sender, and other backend secrets using Convex environment variables, never in this file or Git. Before using a cloud backend, verify the intended deployment and data; deploying backend functions and changing production environment variables are separate actions.

## Preview and launch checks

Build and inspect a Netlify deploy preview before connecting the domain. Verify the adapter is detected in the build logs; check the home page, `/robots.txt`, `/sitemap.xml`, sign-in and role permissions, listings, a test booking, image uploads, maps and both mobile and desktop views. Test authentication and email links after the final origin is configured. The Next.js app uses Proxy and Cache Components, so a successful local build alone does not prove Netlify runtime compatibility.

When ready, add `kadao.app` in Netlify and follow its exact DNS verification instructions at the domain's current DNS provider. Do not change DNS until the preview and production Convex setup are verified. HTTPS is required for location and other browser APIs. Check the [public-site launch checklist](../roadmap/public-site-launch-checklist.md) for indexing and legal-review work.

Netlify Free uses a shared monthly credit allowance; production deploys and traffic consume it, and the site can pause if the allowance is exhausted. Convex is separately metered.

The Netlify build uses Webpack because the Turbopack-generated Node middleware failed in Netlify's Edge bundler. Confirm the adapter and protected routes in a deployment preview before promoting it.

## Web Clerk rollout

- Enable the Clerk Convex integration on the matching Clerk instance. Set its exact frontend API origin (without a trailing slash) as `CLERK_JWT_ISSUER_DOMAIN` on the matching Convex deployment, then deploy the backend.
- On Netlify set `KADAO_WEB_CLERK=true`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, and `CLERK_SECRET_KEY` for that instance. Keep the secret server-side. Production uses its own Clerk instance and the production Convex URL. A development instance belongs on an isolated preview or local environment.
- Keep a working Resend configuration if mobile needs legacy email sign-up or password recovery. To disable those two legacy flows deliberately, set `KADAO_LEGACY_EMAIL_DISABLED=true` on Convex. Existing verified email and staff username credentials can still sign in.
- On a clean production database, verify the owner's Clerk user ID in the production Clerk Dashboard, then run the internal `me:bootstrapBolinao` mutation with `adminSubject`, `adminName`, and the approved initial `settings` and `approvalRef` against production. This creates the Bolinao tenant, its first settings version, and a Clerk-backed super admin. Enter approved fares and emergency contacts before opening bookings. Demo account creation is disabled on production.
- To migrate an existing customer or staff member, verify the Clerk user ID and the target Kadao profile through the existing account or approved staff process. Run internal `me:linkClerkAccount` with that `profileId` and Clerk `subject`. Use the original profile so bookings and roles are preserved. The command rejects an existing link to another identity or profile.
- Verify Clerk OTP, protected-route access, account linking, and logout with both session cookies present in a Netlify preview. Confirm that legacy mobile sign-in still works and that an ordinary tourist receives 403 on admin routes.


## Netlify auth middleware

The web app uses Next.js Edge middleware for request-time authentication and the existing role redirects. Netlify Runtime 5 packages it directly from the Next.js middleware manifest. The Node proxy packaging path on Runtime 5.16.10 failed while emulating Node's `createRequire`, even after a successful Webpack compile. Keep the Edge middleware until an adapter release has been verified with Node proxy packaging. On a deploy, check the Edge Functions bundling log and confirm a signed-out request to a protected page redirects to sign-in.

With `KADAO_WEB_CLERK=true`, `/sign-in` opens the tourist form, `/sign-in?staff=1` opens the existing Kadao sign-in, and `/sign-in/clerk/recover` opens web password recovery. Keep the matching publishable key, secret key, and Convex issuer on that deployment.
