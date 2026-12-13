import { Suspense } from "react";
import { ClerkLogin } from "@/features/auth/clerk-login";
import { SignInForm } from "@/features/auth/sign-in-form";
import { touristReturnPath } from "@/lib/consoles";

export const metadata = { title: "Sign in | Kadao", robots: { index: false, follow: false } };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  if (process.env.KADAO_WEB_CLERK !== "true") return <SignInForm />;
  return <Suspense fallback={<p role="status" className="p-6">Loading account...</p>}><SignInEntry searchParams={searchParams} /></Suspense>;
}

async function SignInEntry({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { returnTo, staff, login } = await searchParams;
  const target = touristReturnPath(typeof returnTo === "string" ? returnTo : null);
  const query = target ? `?returnTo=${encodeURIComponent(target)}` : "";
  return staff === "1" ? <SignInForm clerkHref={`/sign-in/clerk${query}`} initialLogin={typeof login === "string" ? login.slice(0, 80) : ""} /> : <ClerkLogin query={query} />;
}
