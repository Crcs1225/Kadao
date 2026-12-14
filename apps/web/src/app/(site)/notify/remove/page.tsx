import type { Metadata } from "next";

import { NotifyLink } from "@/features/coming-soon/notify-link";
import { PageHero } from "@/features/site/site-parts";

export const metadata: Metadata = { title: "Remove your email · Kadao", robots: { index: false, follow: false } };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { token } = await searchParams;
  return (
    <PageHero eyebrow="Notify me" title="Remove your" accent="email.">
      <p className="mb-6">Press the button and Kadao deletes your address from the list.</p>
      <NotifyLink action="remove" token={typeof token === "string" ? token : ""} />
    </PageHero>
  );
}
