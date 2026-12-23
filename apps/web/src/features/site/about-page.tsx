import { BedDouble, Building2, Car, Check, Compass, Eye, Landmark, Lock, Scale, ShieldCheck, Store, Target, UserCheck, Users, UtensilsCrossed } from "lucide-react";
import Link from "next/link";

import { creditUrl, SPOT_PHOTO_CREDITS } from "./photo-credits";
import { Band, PageHero } from "./site-parts";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

const WHO = [
  { icon: Users, title: "Visitors", body: "Book private rides and tours at a clear price, check resorts, and keep an SOS button on every trip." },
  { icon: Car, title: "Independent drivers", body: "Verified drivers under contract with Kadao. Bookings go around the driver line in turn, with free skips each day; drivers without a smartphone are served by a dispatcher." },
  { icon: Building2, title: "Resorts and stays", body: "Receive booking requests and deposits, manage rooms and promos, and request a driver pick-up for a guest on check-in day." },
  { icon: UtensilsCrossed, title: "Restaurants", body: "Take paid pre-orders for dine-in, pickup or delivery with your own riders, and event-place inquiries." },
  { icon: UserCheck, title: "Local guides", body: "Local guides set their own rates and days, and get tour requests from visitors." },
  { icon: Landmark, title: "The LGU", body: "A read-only view of ride rates, Kadao fees, resort permits, incidents and booking totals. No tourist names or contacts." },
] as const;

const MISSION = [
  "Make local travel simple: book rides, stays, food and guides in one place, at fair and transparent prices.",
  "Give local businesses, drivers and guides modern tools to grow, starting with Bolinao.",
  "Help LGUs oversee tourism with published prices, verified businesses and clear data.",
  "Expand to more municipalities and cities, each run with its own community.",
] as const;

const SERVICES = [
  { icon: Car, title: "Transportation", body: "Private tricycle rides at Kadao's set price per km: one-way, two-way, half-day and whole-day. Your driver takes no other passengers. Motorcycles and cars are coming." },
  { icon: BedDouble, title: "Stays", body: "Resorts, hotels and transients with real availability, promos and a deposit that secures your dates." },
  { icon: UtensilsCrossed, title: "Food", body: "Restaurant menus with prices, paid pre-orders for dine-in, pickup or delivery, and event places for groups." },
  { icon: Compass, title: "Tours and guides", body: "Day rides on suggested routes and local guides, booked ahead and paid fairly." },
] as const;

const AUDIENCES = [
  { icon: Users, tag: "B2C", title: "For travellers", points: ["One account for rides, stays, food and tours", "Prices shown before you book; refunds as credit or to your wallet", "SOS, trip codes and verified drivers"] },
  { icon: Store, tag: "B2B", title: "For partner businesses", points: ["Bookings, orders and payments in one dashboard", "Your own customer records (CRM) and promos with Kadao Business", "Get paid through the payment gateway; Kadao keeps only a small fee"] },
] as const;

const PRINCIPLES = [
  { icon: Scale, title: "Clear prices", body: "Kadao publishes one per-kilometre rate card for each kind of vehicle. Every booking keeps the price it was quoted." },
  { icon: Users, title: "Fair to every driver", body: "The rotation is enforced on the server. No driver can jump the turn order, and timeouts move the booking to the next driver." },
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
    items: ["Real GCash and Maya payments", "Sign-in by phone, offline trips, Android release", "15–20 drivers in Bolinao for a month"],
  },
  {
    phase: "Phase 2",
    title: "Grow in Bolinao",
    when: "Mar – May 2027",
    status: "later",
    items: ["Local guides", "Booking ahead", "Online booking at resorts"],
  },
  {
    phase: "Phase 3",
    title: "More towns and cities",
    when: "From Jul 2027",
    status: "later",
    items: ["Other municipalities and cities join with their own drivers, rates and businesses", "Kadao Business: CRM and tools for partner businesses", "Tourism data and regulation tools for each LGU"],
  },
] as const;

/** Public About page: what Kadao is, who it serves, and the rules it keeps. */
export function AboutPage() {
  return (
    <>
      <PageHero eyebrow="About Kadao" title="All-in-one local travel," accent="built with the town.">
        Kadao is the all-in-one travel assistance platform of <strong>KBITSolutions</strong>: from bookings and transportation to food, stays and local guides. We started in Bolinao,
        Pangasinan, so visitors book with confidence and local drivers and businesses earn fairly.
      </PageHero>

      <Band title="Who we are" intro="Kadao is one of the business brands of KBITSolutions, a technology company building tools for local tourism and the businesses around it.">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-[2rem] bg-gradient-to-br from-primary to-violet-600 p-8 text-white shadow-cta">
            <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-white/15"><Eye size={24} aria-hidden /></span>
            <p className="text-xs font-bold tracking-widest text-white/80 uppercase">Vision</p>
            <p className="mt-2 text-2xl leading-snug font-extrabold">Every local destination in the Philippines easy to visit, fairly run and good for the people who live there.</p>
          </div>
          <div className="rounded-[2rem] border border-line bg-white p-8">
            <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary"><Target size={24} aria-hidden /></span>
            <p className="text-xs font-bold tracking-widest text-muted uppercase">Mission</p>
            <ul className="mt-3 space-y-3 text-ink">
              {MISSION.map((m) => <li key={m} className="flex gap-3"><Check size={18} className="mt-1 shrink-0 text-primary" aria-hidden />{m}</li>)}
            </ul>
          </div>
        </div>
      </Band>

      <Band tint="bg-transparent" title="Everything for a trip, in one app" intro="One account for the whole visit, and one place for local businesses to be found and booked.">
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map((s) => (
            <li key={s.title} className="rounded-[2rem] border border-white/40 bg-white/75 p-7 backdrop-blur-md">
              <span className="mb-5 flex size-12 items-center justify-center rounded-2xl bg-primary-soft text-primary"><s.icon size={24} aria-hidden /></span>
              <h3 className="mb-2 text-lg font-bold text-ink">{s.title}</h3>
              <p className="text-muted">{s.body}</p>
            </li>
          ))}
        </ul>
      </Band>

      <Band title="For travellers and for businesses" intro="Kadao is both B2C and B2B: an app for visitors, and the tools local businesses use to run their bookings.">
        <div className="grid gap-6 md:grid-cols-2">
          {AUDIENCES.map((a) => (
            <div key={a.title} className="rounded-[2rem] bg-cream p-8">
              <span className="mb-4 flex size-12 items-center justify-center rounded-2xl bg-white text-primary shadow-sm"><a.icon size={24} aria-hidden /></span>
              <p className="text-xs font-bold tracking-widest text-primary uppercase">{a.tag}</p>
              <h3 className="mt-1 text-xl font-extrabold text-ink">{a.title}</h3>
              <ul className="mt-4 space-y-2 text-muted">
                {a.points.map((p) => <li key={p} className="flex gap-2"><Check size={16} className="mt-1 shrink-0 text-primary" aria-hidden />{p}</li>)}
              </ul>
            </div>
          ))}
        </div>
      </Band>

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

      <Band id="roadmap" title="Roadmap" intro="Where Kadao is today and what comes next. Building is the quick part: the pilot starts once the LGU permits are in place, so these dates can move.">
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
              Everything on this site works today as a demo, with sample data and demo payments. The pilot runs in Bolinao once the LGU permits are in place. Bolinao is the first town; the platform is built so other towns can join later.
            </p>
          </div>
          <div className="rounded-[2rem] border border-line bg-cream p-8">
            <p className="text-xs font-bold uppercase tracking-widest text-muted">For partners</p>
            <p className="mt-2 text-2xl font-extrabold text-ink">Drivers, resorts and the LGU</p>
            <p className="mt-3 text-muted">Dispatchers, resort owners, the admin and the LGU use the Kadao console on the web.</p>
            <Link href="/sign-in" className={cn(btn.primary, "mt-6 px-6 md:min-h-11")}>
              Sign in
            </Link>
          </div>
        </div>
      </Band>

      <Band tint="bg-transparent" id="photo-credits" title="Photo credits" intro="The place photos in the Kadao web and mobile apps come from Wikimedia Commons or from the places themselves. Thank you to the photographers.">
        <ul className="space-y-2 text-sm text-muted">
          {Object.values(SPOT_PHOTO_CREDITS).map((c) => (
            <li key={c.source}>
              {c.place}: <a href={creditUrl(c)} className="font-semibold text-primary underline">photo by {c.author}</a>
              {c.license ? <> (<a href={c.license.url} className="underline">{c.license.label}</a>, resized and cropped)</> : c.permission ? " (used with permission)" : " (public domain)"}
            </li>
          ))}
        </ul>
      </Band>
    </>
  );
}
