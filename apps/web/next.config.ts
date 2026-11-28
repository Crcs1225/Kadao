import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Always defined, so the build inlines it and drops the demo-login code (and the shared demo
  // password) from production bundles unless the hosted demo turns it on.
  env: { NEXT_PUBLIC_DEMO_LOGINS: process.env.NEXT_PUBLIC_DEMO_LOGINS === "true" ? "true" : "false" },
  transpilePackages: ["@kadao/core", "@kadao/backend", "@kadao/ui"],
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
