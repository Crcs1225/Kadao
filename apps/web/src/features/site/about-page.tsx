import { Building2, Car, Check, Landmark, Lock, Scale, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";

import { Band, PageHero } from "./site-parts";

const WHO = [
  { icon: Users, title: "Visitors", body: "Book rides and tours at the official fare, check resorts, and keep an SOS button on every trip." },
  { icon: Car, title: "TODA drivers", body: "Bookings go around the terminal line in turn, with free skips each day. Drivers without a smartphone are served by the TODA dispatcher." },
  { icon: Building2, title: "Resorts", body: "Receive booking requests and inquiries, and request a TODA pick-up for a guest on their check-in day." },
  { icon: Landmark, title: "The LGU", body: "A read-only view of approved fares, resort permits, incidents and booking totals. No tourist names or contacts." },
] as const;

const PRINCIPLES = [
  { icon: Scale, title: "Official fares only", body: "Fares come from versioned tables with an LGU approval reference. Every booking keeps the fare it was quoted." },
  { icon: Users, title: "Fair to every driver", body: "The rotation is enforced on the server. No driver can jump the line, and timeouts move the booking to the next driver." },
  { icon: ShieldCheck, title: "Safety first", body: "Verified drivers, trip codes, SOS, and reports that pause a driver until reviewed." },
  { icon: Lock, title: "Privacy by default", body: "Drivers and resorts see only a first name. Precise SOS locations are deleted after 30 days." },
] as const;

const ROADMAP = [
  {
    phase: "Phase 0",
    title: "Working demo",
    when: "Nov – Dec 2026",
    status: "now",
    items: ["Book rides and tours, pay the booking fee (demo payments)", "Rotation queue, driver and dispatcher apps", "Resorts, safety tools, admin and LGU views"],
  },
  {
    phase: "Phase 1",
    title: "Pilot in Bolinao",
    when: "Jan – Feb 2027",
    status: "next",
    items: ["Real GCash and Maya payments", "Sign-in by phone, offline trips, Android release", "One TODA terminal with 15–20 drivers for a month"],
  },
  {
    phase: "Phase 2",
    title: "Grow in Bolinao",
    when: "Mar – May 2027",
    status: "later",
    items: ["Accredited local guides", "Booking ahead", "Online booking at verified resorts"],
  },
  {
    phase: "Phase 3",
    title: "More towns",
    when: "From Jul 2027",
    status: "later",
    items: ["Other towns join with their own TODA, fares and resorts"],
  },
] as const;

/** Public About page: what Kadao is, who it serves, and the rules it keeps. */
export function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About Kadao" title="Local travel, built" accent="with the town.">
        Kadao is a local travel app for Bolinao, Pangasinan. It puts the TODA tricycle line, the approved fares and the town&apos;s resorts in one place, so visitors book with confidence and
        local drivers and businesses earn fairly.
      </PageHero>

      <Band title="Who Kadao is for">
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {WHO.map((w) => (
            <li key={w.title} className="rounded-[2rem] bg-cream p-7">
              <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-white shadow-sm">
                <w.icon size={24} className="text-primary" aria-hidden />
              </span>
              <h3 className="mb-2 text-lg font-bold text-ink">{w.title}</h3>
              <p className="text-muted">{w.body}</p>
            </li>
          ))}
        </ul>
      </Band>

      <Band tint="bg-transparent" title="The rules we keep">
        <ul className="grid gap-6 sm:grid-cols-2">
          {PRINCIPLES.map((p) => (
            <li key={p.title} className="flex gap-5 rounded-[2rem] border border-white/40 bg-white/75 p-7 backdrop-blur-md">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-lg">
                <p.icon size={24} className="text-primary" aria-hidden />
              </span>
              <div>
                <h3 className="mb-1 text-lg font-bold text-ink">{p.title}</h3>
                <p className="text-muted">{p.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </Band>

      <Band id="roadmap" title="Roadmap" intro="Where Kadao is today and what comes next. Building is the quick part: the pilot starts once the TODA and the LGU have agreed, so these dates can move.">
        <ol className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
          {ROADMAP.map((r) => (
            <li
              key={r.phase}
              aria-current={r.status === "now" ? "step" : undefined}
              className={`relative rounded-[2rem] p-7 ${r.status === "now" ? "bg-primary text-white shadow-cta" : r.status === "next" ? "border-2 border-primary/30 bg-white" : "border border-line bg-white"}`}
            >
              <p className={`text-xs font-bold uppercase tracking-widest ${r.status === "now" ? "text-white/80" : "text-muted"}`}>
                {r.phase} · {r.when}
              </p>
              <h3 className={`mt-2 text-xl font-extrabold ${r.status === "now" ? "text-white" : "text-ink"}`}>{r.title}</h3>
              {r.status === "now" ? <span className="mt-3 inline-flex rounded-full bg-white px-3 py-1 text-xs font-bold text-primary">You are here</span> : null}
              {r.status === "next" ? <span className="mt-3 inline-flex rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary">Next</span> : null}
              <ul className={`mt-4 space-y-2 text-sm ${r.status === "now" ? "text-white/90" : "text-muted"}`}>
                {r.items.map((item) => (
                  <li key={item} className="flex gap-2">
                    <Check size={16} className={`mt-0.5 shrink-0 ${r.status === "now" ? "text-white" : "text-primary"}`} aria-hidden /> {item}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </Band>

      <Band title="Where we are now">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-[2rem] bg-primary p-8 text-white">
            <p className="text-xs font-bold uppercase tracking-widest opacity-80">Status</p>
            <p className="mt-2 text-2xl font-extrabold">Working demo, pilot next</p>
            <p className="mt-3 text-white/85">
              Everything on this site works today as a demo, with sample data and demo payments. The pilot runs one TODA terminal in Bolinao once the TODA and the LGU agree. Bolinao is the first town; the platform is built so other towns can join later.
            </p>
          </div>
          <div className="rounded-[2rem] border border-line bg-cream p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-muted">For partners</p>
            <p className="mt-2 text-2xl font-extrabold text-ink">TODA, resorts and the LGU</p>
            <p className="mt-3 text-muted">Dispatchers, resort owners, the admin and the LGU use the Kadao console on the web.</p>
            <Link href="/sign-in" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-primary px-6 font-semibold text-white">
              Sign in
            </Link>
          </div>
        </div>
      </Band>
    </>
  );
}
