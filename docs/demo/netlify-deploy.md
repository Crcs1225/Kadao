# Deploy Kadao web to Netlify

The web app is an npm workspace in this repository. Netlify's maintained Next.js adapter is detected automatically; do not add or pin the legacy `@netlify/plugin-nextjs` plugin.

## Connect the repository

1. In Netlify, import the Kadao Git repository and choose the `main` branch.
2. Set **Package directory** to `apps/web`. Leave **Base directory** empty so dependencies are installed from the repository root. Netlify reads `apps/web/netlify.toml` and runs `npm run build -w @kadao/web`; its publish directory is `apps/web/.next` relative to the root.
3. Set the environment variables below before building. Choose Node.js 22 (also configured in `netlify.toml`).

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
