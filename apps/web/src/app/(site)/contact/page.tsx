import type { Metadata } from "next";
import Link from "next/link";

import { LEGAL_LINKS, SUPPORT_EMAIL } from "@/features/site/legal-pages";
import { Band, PageHero } from "@/features/site/site-parts";

export const metadata: Metadata = { alternates: { canonical: "/contact" }, title: "Contact us · Kadao", description: "Email Kadao support, work with Kadao, or find help on refunds and your account." };

const card = "rounded-[2rem] bg-white p-6 shadow-soft";

/** Contact (decided 2026-12-14): where to write, how to partner, and the help pages. No form, so nothing to moderate. */
export default function Page() {
  return (
    <>
      <PageHero eyebrow="Contact us" title="We're here" accent="to help.">
        <p>For a booking, a refund or your account, email us and we will get back to you.</p>
      </PageHero>
      <Band title="How to reach us" tint="bg-transparent">
        <ul className="grid gap-5 sm:grid-cols-3">
          <li className={card}>
            <h2 className="font-bold">Help with Kadao</h2>
            <p className="mt-1 text-sm text-muted">Bookings, payments, refunds and your account.</p>
            <a href={`mailto:${SUPPORT_EMAIL}`} className="mt-4 inline-block break-all font-semibold text-primary hover:underline">{SUPPORT_EMAIL}</a>
            <p className="mt-3 text-xs text-muted">In an emergency during a trip, use the SOS button in the app or call 911.</p>
          </li>
          <li className={card}>
            <h2 className="font-bold">Work with Kadao</h2>
            <p className="mt-1 text-sm text-muted">Drivers, boat operators, guides, resorts, restaurants, vehicle rentals, bands and entertainers.</p>
            <Link href="/partners#request" className="mt-4 inline-block font-semibold text-primary hover:underline">Request access</Link>
          </li>
          <li className={card}>
            <h2 className="font-bold">Answers and rules</h2>
            <ul className="mt-2 space-y-2 text-sm">
              {LEGAL_LINKS.map((l) => <li key={l.href}><Link href={l.href} className="font-semibold text-primary hover:underline">{l.label}</Link></li>)}
              <li><Link href="/dashboard/account" className="font-semibold text-primary hover:underline">Your account (download or delete your data)</Link></li>
            </ul>
          </li>
        </ul>
      </Band>
    </>
  );
}
