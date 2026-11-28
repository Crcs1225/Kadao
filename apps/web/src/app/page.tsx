"use client";

import { api } from "@kadao/backend/api";
import { useAuthActions } from "@convex-dev/auth/react";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { allowedConsoles } from "@/lib/consoles";

/** Console index: shows the consoles this account can open. */
export default function Home() {
  const profile = useQuery(api.me.profile, {});
  const { signOut } = useAuthActions();
  const router = useRouter();
  const consoles = profile ? allowedConsoles(profile.activeRole) : [];

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 p-6">
      <h1 className="text-3xl font-extrabold tracking-tight text-ink">Bolinao Travel</h1>
      <p className="mt-1 text-muted">{profile ? `Welcome, ${profile.name}.` : "Loading…"}</p>

      {profile && consoles.length === 0 ? (
        <div className="mt-6 rounded-card border border-line bg-white p-5">
          <p className="font-bold text-ink">This account uses the mobile app</p>
          <p className="text-sm text-muted">Tourists and drivers book and drive in the Bolinao Travel app.</p>
        </div>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {consoles.map((c) => (
          <Link key={c.href} href={c.href} className="rounded-card border border-line bg-white p-5 shadow-soft transition hover:border-primary active:scale-[0.98]">
            <h2 className="font-bold text-ink">{c.title}</h2>
            <p className="text-sm text-muted">{c.summary}</p>
          </Link>
        ))}
      </div>

      <button onClick={() => void signOut().then(() => router.replace("/sign-in"))} className="mt-8 text-sm font-semibold text-danger">
        Sign out
      </button>
    </main>
  );
}
