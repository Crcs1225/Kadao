import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vitest/config";

/**
 * Convex Auth hashes passwords with WASM (`password-hash-wasm`), importing `*.wasm` as a
 * `WebAssembly.Module` the way the Convex bundler does. Give Vitest the same behavior.
 */
function wasmModule(): Plugin {
  return {
    name: "wasm-as-module",
    enforce: "pre",
    load(id) {
      if (!id.split("?")[0]!.endsWith(".wasm")) return null;
      const base64 = readFileSync(id.split("?")[0]!).toString("base64");
      return `const bytes = Uint8Array.from(atob(${JSON.stringify(base64)}), (c) => c.charCodeAt(0));
export default new WebAssembly.Module(bytes);`;
    },
  };
}

export default defineConfig({
  plugins: [wasmModule()],
  test: {
    environment: "edge-runtime",
    // Dispatch fixtures sign in several users through WASM password hashing.
    testTimeout: 60_000,
    // A fully configured cloud deployment (auth.ts refuses to load on cloud without the email settings).
    env: {
      DEMO_MODE: "true",
      // Admin, super admin, LGU and accountant demo logins never use the shared demo password on a hosted demo.
      DEMO_STAFF_PASSWORD: "Staff-Demo-Test-2026",
      CLERK_JWT_ISSUER_DOMAIN: "https://clerk.example.test",
      CONVEX_CLOUD_URL: "https://test.convex.cloud",
      CONVEX_SITE_URL: "https://test.convex.site",
      SITE_URL: "https://kadao.test",
      RESEND_API_KEY: "re_test_key",
      AUTH_EMAIL_FROM: "Kadao <auth@kadao.test>",
    },
    server: { deps: { inline: ["convex-test", "@convex-dev/auth", "@convex-dev/rate-limiter", "@convex-dev/batch-worker","password-hash-wasm"] } },
  },
});
