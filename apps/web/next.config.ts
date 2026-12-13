import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.KADAO_DEV_DIST_DIR ? { distDir: process.env.KADAO_DEV_DIST_DIR } : {}),
  // Always defined, so the build inlines it and drops the demo-login code (and the shared demo
  // password) from production bundles unless the hosted demo turns it on.
  env: { NEXT_PUBLIC_DEMO_LOGINS: process.env.NEXT_PUBLIC_DEMO_LOGINS === "true" ? "true" : "false" },
  transpilePackages: ["@kadao/core", "@kadao/backend", "@kadao/ui"],
  cacheComponents: true,
  // No other site may frame the app (clickjacking on console actions); sensible defaults besides.
  // Geolocation stays allowed for this origin: the tourist SOS button uses it. The camera too: drivers scan the trip QR.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          // Directives that do not restrict scripts (Clerk, Convex and Next inline scripts need a nonce-based policy first).
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
        ],
      },
    ];
  },
  partialPrefetching: true,
};

export default nextConfig;
