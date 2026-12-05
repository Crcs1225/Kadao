import { SignIn } from "@clerk/nextjs";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClerkGoogleCallback, ClerkLogin } from "@/features/auth/clerk-login";
import { ClerkRecovery } from "@/features/auth/clerk-recovery";
import { touristReturnPath } from "@/lib/consoles";

export const metadata = { title: "Sign in | Kadao", robots: { index: false, follow: false } };

type RouteProps = PageProps<"/sign-in/clerk/[[...flow]]">;

export default function ClerkPage(props: RouteProps) {
  if (process.env.KADAO_WEB_CLERK !== "true") notFound();
  return <Suspense fallback={<p role="status" className="p-6">Loading account...</p>}><ClerkForm {...props} /></Suspense>;
}

async function ClerkForm({ params, searchParams }: RouteProps) {
  const [{ flow }, { returnTo }] = await Promise.all([params, searchParams]);
  const target = touristReturnPath(typeof returnTo === "string" ? returnTo : null);
  const query = target ? `?returnTo=${encodeURIComponent(target)}` : "";
  if (flow?.[0] === "managed") {
    return (
      <main className="grid min-h-dvh place-items-center bg-cream p-4">
        <SignIn path="/sign-in/clerk/managed" forceRedirectUrl={`/console${query}`} signUpUrl={`/sign-up/clerk/managed${query}`} appearance={{ variables: { colorPrimary: "#3A86FF", borderRadius: "16px", fontFamily: "var(--font-jakarta)" } }} />
      </main>
    );
  }
  if (flow?.[0] === "recover" && flow.length === 1) return <ClerkRecovery query={query} />;
  if (flow?.[0] === "google-callback" && flow.length === 1) return <ClerkGoogleCallback query={query} />;
  if (flow?.length) notFound();
  return <ClerkLogin query={query} />;
}
