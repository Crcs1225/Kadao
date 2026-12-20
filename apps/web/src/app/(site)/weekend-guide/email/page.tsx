import type { Metadata } from "next";

import { WeekendGuideEmailSettings } from "@/features/site/weekend-guide-form";

export const metadata: Metadata = {
  title: "Bolinao Weekend Guide email preferences · Kadao",
  robots: { index: false },
  referrer: "no-referrer",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string | string[] }> }) {
  const { token } = await searchParams;
  return (
    <section className="mx-auto max-w-2xl space-y-5 px-5 py-12">
      <h1 className="text-3xl font-extrabold">Weekend Guide email preferences</h1>
      {typeof token === "string" && /^[0-9a-f]{32}$/.test(token)
        ? <WeekendGuideEmailSettings token={token} />
        : <p>This email preferences link is invalid.</p>}
    </section>
  );
}
