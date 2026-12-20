import type { Metadata } from "next";
import Image from "next/image";

import { WeekendGuideLinks } from "@/features/site/weekend-guide-form";

export const metadata: Metadata = { title: "Your Bolinao Weekend Guide · Kadao", robots: { index: false } };

export default function Page() {
  return (
    <article className="mx-auto grid max-w-4xl gap-9 px-5 py-12 sm:px-8">
      <header>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Bolinao Weekend Guide</h1>
        <p className="mt-3 text-lg text-muted">Two days, one overnight stay, and time for the coast and town.</p>
      </header>
      <Image src="/tour-stops/patar.webp" alt="Patar Beach in Bolinao" width={900} height={500}
        className="aspect-[2/1] w-full rounded-3xl object-cover" />
      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Saturday · Patar coast</h2>
        <p><strong>Morning.</strong> Start at Cape Bolinao Lighthouse for the coastal view. Plan for an exterior visit and confirm access locally.</p>
        <p><strong>Afternoon.</strong> Have lunch near Patar, check in to your stay, and leave the rest of the afternoon free for Patar Beach.</p>
      </section>
      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Sunday · Falls and town</h2>
        <p><strong>Morning.</strong> Check out early and choose one Bolinao Falls stop. Ask about access and conditions before setting off.</p>
        <p><strong>Afternoon.</strong> Lunch in town, then visit St. James the Great Parish Church if it’s open. Leave time for your onward ride.</p>
      </section>
      <section className="space-y-3 rounded-3xl border border-line bg-white p-5 sm:p-7">
        <h2 className="text-2xl font-extrabold">Sample budget for two</h2>
        <p className="text-sm text-muted">Illustrative allocations in Philippine pesos. Confirm fares, room rates and site fees before the trip.</p>
        <dl className="divide-y divide-line">
          {[["One room for one night", "₱1,500"], ["Local rides", "₱1,200"], ["Meals and snacks", "₱1,200"], ["Site fees and buffer", "₱400"], ["Total before travel to Bolinao", "₱4,300"]].map(([label, price]) => (
            <div key={label} className="flex justify-between gap-4 py-2"><dt>{label}</dt><dd className="whitespace-nowrap font-semibold">{price}</dd></div>
          ))}
        </dl>
      </section>
      <section className="space-y-3">
        <h2 className="text-2xl font-extrabold">Plan your trip</h2>
        <WeekendGuideLinks />
        <p className="text-sm text-muted">Check access and announcements with the <a className="font-semibold underline" href="https://www.btmsbolinao.com/BTMS">Bolinao Municipal Tourism Office</a>.</p>
      </section>
    </article>
  );
}
