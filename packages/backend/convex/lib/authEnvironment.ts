import { env } from "../_generated/server";

export function clerkIssuer() {
  const issuer = env.CLERK_JWT_ISSUER_DOMAIN;
  return issuer === "disabled" ? undefined : issuer;
}

export function legacyEmailDisabled() {
  return env.KADAO_LEGACY_EMAIL_DISABLED === "true";
}
