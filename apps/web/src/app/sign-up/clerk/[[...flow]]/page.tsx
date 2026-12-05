import { SignUp } from "@clerk/nextjs";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClerkSignup } from "@/features/auth/clerk-signup";
import { touristReturnPath } from "@/lib/consoles";

export const metadata = { title: "Create account | Kadao", robots: { index: false, follow: false } };

type RouteProps = PageProps<"/sign-up/clerk/[[...flow]]">;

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
        <SignUp path="/sign-up/clerk/managed" forceRedirectUrl={`/console${query}`} signInUrl={`/sign-in/clerk/managed${query}`} appearance={{ variables: { colorPrimary: "#3A86FF", borderRadius: "16px", fontFamily: "var(--font-jakarta)" } }} />
      </main>
    );
  }
  if (flow?.length) notFound();
  return <ClerkSignup query={query} />;
}
