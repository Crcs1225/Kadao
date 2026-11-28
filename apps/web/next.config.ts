import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
