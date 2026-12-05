import { Suspense } from "react";
import { touristReturnPath } from "@/lib/consoles";
import { SignInForm } from "@/features/auth/sign-in-form";

export const metadata = { title: "Sign in | Kadao" };

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <>
      {process.env.KADAO_WEB_CLERK === "true" && (
        <div className="bg-cream p-4 text-center text-sm font-semibold text-primary">
          <Suspense fallback={null}><ClerkEntry searchParams={searchParams} /></Suspense>
        </div>
      )}
      <SignInForm />
    </>
  );
}

async function ClerkEntry({ searchParams }: Pick<PageProps<"/sign-in">, "searchParams">) {
  const { returnTo } = await searchParams;
  const target = touristReturnPath(typeof returnTo === "string" ? returnTo : null);
  const query = target ? `?returnTo=${encodeURIComponent(target)}` : "";
  return <a href={`/sign-in/clerk${query}`} className="underline">Continue with Clerk</a>;
}
