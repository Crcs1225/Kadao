import type { Metadata } from "next";
import Image from "next/image";

import { WeekendGuideForm } from "@/features/site/weekend-guide-form";

export const metadata: Metadata = {
  title: "Free 2-day Bolinao itinerary and budget · Kadao",
  description: "Get a free two-day Bolinao itinerary with beach and town stops, a sample budget, and local booking links.",
  alternates: { canonical: "/weekend-guide" },
};

export default function Page() {
  return (
    <section className="mx-auto grid max-w-6xl items-center gap-8 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:py-20">
      <div className="space-y-6">
        <div>
          <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Bolinao Weekend Guide</h1>
          <p className="mt-4 max-w-lg text-lg text-muted">Two days in Bolinao, from Patar Beach and the lighthouse to the falls and the town center. Get the itinerary, a sample budget, and links to plan your stay.</p>
        </div>
        <WeekendGuideForm />
      </div>
      <Image src="/tour-stops/patar.webp" alt="Patar Beach in Bolinao" width={900} height={650} priority
        className="aspect-[4/3] w-full rounded-3xl object-cover" />
    </section>
  );
}
