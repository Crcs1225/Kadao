/** Settings that email sign-up and password reset need on a cloud deployment. */
export type EmailSettings = {
  CONVEX_CLOUD_URL: string;
  SITE_URL?: string;
  RESEND_API_KEY?: string;
  AUTH_EMAIL_FROM?: string;
};

/** Local development (127.0.0.1 / localhost) uses safe defaults; any other deployment must set everything. */
export function emailSettingsProblems(env: EmailSettings): string[] {
  const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/.test(env.CONVEX_CLOUD_URL);
  if (local) return [];
  const problems: string[] = [];
  if (!env.SITE_URL?.startsWith("https://")) problems.push("SITE_URL (the web app's https:// address)");
  if (!env.RESEND_API_KEY) problems.push("RESEND_API_KEY");
  if (!env.AUTH_EMAIL_FROM || env.AUTH_EMAIL_FROM.includes("@resend.dev")) {
    problems.push("AUTH_EMAIL_FROM (an address on your domain verified in Resend)");
  }
  return problems;
}
