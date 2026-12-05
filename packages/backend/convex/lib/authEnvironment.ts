declare const process: { env: { CLERK_JWT_ISSUER_DOMAIN?: string; KADAO_LEGACY_EMAIL_DISABLED?: string } };

export function clerkIssuer() {
  return process.env.CLERK_JWT_ISSUER_DOMAIN;
}

export function legacyEmailDisabled() {
  return process.env.KADAO_LEGACY_EMAIL_DISABLED === "true";
}
