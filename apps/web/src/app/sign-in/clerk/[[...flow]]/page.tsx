import { SignIn } from "@clerk/nextjs";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { touristReturnPath } from "@/lib/consoles";

export const metadata = { robots: { index: false, follow: false } };

type RouteProps = PageProps<"/sign-in/clerk/[[...flow]]">;

export default function ClerkPage({ searchParams }: RouteProps) {
  if (process.env.KADAO_WEB_CLERK !== "true") notFound();
  return (
    <main className="grid min-h-screen place-items-center bg-cream p-4">
      <Suspense fallback={<p role="status">Loading account…</p>}>
        <ClerkForm searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
async function ClerkForm({ searchParams }: Pick<RouteProps, "searchParams">) {
  const { returnTo } = await searchParams;
  const target = touristReturnPath(typeof returnTo === "string" ? returnTo : null);
  const query = target ? `?returnTo=${encodeURIComponent(target)}` : "";
  return <SignIn forceRedirectUrl={`/console${query}`} signUpUrl={`/sign-up/clerk${query}`} />;
}
