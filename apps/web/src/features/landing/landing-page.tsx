import {
  AlertTriangle,
  Building2,
  Car,
  CheckCircle2,
  ChevronRight,
  Hash,
  Map as MapIcon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";

import { FareCheck } from "./fare-check";

/**
 * Public landing page (from the Superdesign draft "Kadao - Bolinao Local Travel Platform").
 * Every claim here must be true of the product today: no invented numbers, reviews or store links.
 */
export function LandingPage() {
  return (
    <>
      <Hero />
      <Services />
      <Safety />
      <HowItWorks />
      <AppCta />
    </>
  );
}

function Hero() {
  return (
    <section className="px-4 pb-20 pt-12 sm:px-6 sm:pb-32 sm:pt-20">
      <div className="mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div className="space-y-7">
          <p className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent/20 px-4 py-2">
            <Sparkles size={16} className="text-primary" aria-hidden />
            <span className="text-xs font-bold uppercase tracking-wider text-primary sm:text-sm">Coming to Bolinao, Pangasinan</span>
          </p>
          <h1 className="text-5xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-6xl lg:text-7xl">
            Explore Bolinao <br />
            <span className="bg-gradient-to-br from-primary to-accent bg-clip-text text-transparent">your way.</span>
          </h1>
          <p className="max-w-lg text-lg leading-relaxed text-muted">
            Book TODA tricycle rides and tours at the official fares, and find resorts with their permit status shown. Pay only a small booking fee online. The fare
            goes to your driver in cash.
          </p>

          <FareCheck />

          <ul className="flex flex-wrap gap-x-6 gap-y-2 pt-2 text-sm text-muted">
            <li className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-success" aria-hidden /> Official TODA fares
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-success" aria-hidden /> Fair rotation for drivers
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2 size={16} className="text-success" aria-hidden /> SOS on every trip
            </li>
          </ul>
        </div>

        <div className="relative">
          <div className="group relative z-10 aspect-[4/5] overflow-hidden rounded-[3rem] shadow-2xl">
            <Image
              src="/landing/hero-beach.jpg"
              alt="Sandy beach at sunset"
              fill
              priority
              sizes="(min-width: 1024px) 40vw, 100vw"
              className="object-cover transition-transform duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-primary/40 to-transparent" />
            <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-3 rounded-3xl border border-white/40 bg-white/75 p-4 backdrop-blur-md sm:inset-x-8 sm:bottom-8 sm:p-6">
              <div className="flex items-center gap-3 sm:gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white">
                  <ShieldCheck size={24} className="text-success" aria-hidden />
                </span>
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-muted">Verified driver</p>
                  <p className="font-bold text-ink">Approved by the TODA</p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs font-bold uppercase text-muted">Fare</p>
                <p className="font-bold text-primary">Shown first</p>
              </div>
            </div>
          </div>
          <div aria-hidden className="absolute -right-10 -top-10 size-32 rounded-full bg-pink opacity-70 mix-blend-multiply blur-xl" />
          <div aria-hidden className="absolute -bottom-10 -left-10 size-32 rounded-full bg-accent opacity-70 mix-blend-multiply blur-xl" />
        </div>
      </div>
    </section>
  );
}

const SERVICES = [
  {
    id: "rides",
    icon: Car,
    title: "Quick rides",
    body: "The next TODA driver in line takes your ride. You see the official fare before you book.",
    tint: "bg-cream",
    href: "/discover",
    cta: "See destinations and fares",
  },
  {
    id: "tours",
    icon: MapIcon,
    title: "Multi-stop tours",
    body: "Patar Beach, the lighthouse, Enchanted Cave and more in one trip. Extra time is charged only if you confirm it.",
    tint: "bg-primary-soft",
    href: "/discover#tours",
    cta: "View tour packages",
  },
  {
    id: "resorts",
    icon: Building2,
    title: "Resorts you can check",
    body: "Each resort shows whether its permit is verified, pending or not on file. Request a stay or send an inquiry.",
    tint: "bg-[#F3E8FF]",
    href: "/resorts",
    cta: "Browse resorts",
  },
  {
    id: "drivers",
    icon: Users,
    title: "Fair for drivers",
    body: "Bookings go around the terminal line in turn. Drivers without a smartphone get offers through the TODA dispatcher.",
    tint: "bg-[#FFE8EE]",
    href: "/about",
    cta: "How Kadao works",
  },
] as const;

function Services() {
  return (
    <section id="services" className="scroll-mt-20 bg-white px-4 py-20 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-7xl">
        <div className="mx-auto mb-14 max-w-2xl text-center sm:mb-20">
          <h2 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Everything you need <br /> to explore the town
          </h2>
          <p className="text-muted">From a quick ride across town to a full day of beaches and caves, Kadao connects you with Bolinao&apos;s TODA drivers and resorts.</p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {SERVICES.map((s) => (
            <article
              key={s.id}
              className={`group scroll-mt-24 rounded-[2.5rem] p-8 transition-all duration-300 hover:-translate-y-2 hover:shadow-[0_20px_40px_rgba(58,134,255,0.1)] ${s.tint}`}
            >
              <span className="mb-8 flex size-16 items-center justify-center rounded-2xl bg-white shadow-sm transition-colors group-hover:bg-primary">
                <s.icon size={30} className="text-primary transition-colors group-hover:text-white" aria-hidden />
              </span>
              <h3 className="mb-4 text-2xl font-bold">{s.title}</h3>
              <p className="mb-8 text-muted">{s.body}</p>
              <Link href={s.href} className="inline-flex items-center gap-2 font-bold text-primary transition-all hover:gap-3">
                {s.cta} <ChevronRight size={18} aria-hidden />
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

const SAFETY = [
  { icon: ShieldCheck, tone: "text-success", title: "TODA-verified drivers", body: "Drivers are approved by the TODA and the Kadao admin before they receive bookings." },
  { icon: AlertTriangle, tone: "text-danger", title: "SOS on every trip", body: "Share your location in one tap, or call 911 and local emergency numbers from the app." },
  { icon: Hash, tone: "text-primary", title: "Trip codes", body: "Your trip starts only when you show your code, so you always ride with the driver assigned to you." },
  { icon: Star, tone: "text-star", title: "Real ratings", body: "Only tourists who completed a trip can rate it. Serious reports pause the driver until the admin reviews them." },
] as const;

function Safety() {
  return (
    <section id="safety" className="scroll-mt-20 px-4 py-20 sm:px-6 sm:py-24">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] border border-white/40 bg-white/70 p-6 backdrop-blur-md sm:rounded-[3rem] sm:p-12 lg:p-20">
        <div className="relative z-10 grid items-center gap-16 lg:grid-cols-2 lg:gap-20">
          <div>
            <h2 className="mb-8 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
              Safety is our <br /> <span className="text-primary">first priority</span>
            </h2>
            <ul className="space-y-7">
              {SAFETY.map((s) => (
                <li key={s.title} className="flex gap-5">
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white shadow-lg">
                    <s.icon size={24} className={s.tone} aria-hidden />
                  </span>
                  <div>
                    <h3 className="mb-1 text-lg font-bold">{s.title}</h3>
                    <p className="text-muted">{s.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative mx-auto w-full max-w-sm sm:pb-10">
            <div className="rotate-2 rounded-3xl bg-white p-5 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-widest text-muted">Your driver</p>
                <span className="rounded-full bg-success-soft px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-success">Verified</span>
              </div>
              <div className="flex items-center gap-4">
                <Image src="/landing/driver.jpg" alt="" width={64} height={64} className="size-16 rounded-2xl object-cover" />
                <div className="flex-1">
                  <p className="font-bold text-ink">Name, plate and photo</p>
                  <p className="flex items-center gap-1 text-sm text-muted">
                    <Star size={14} className="fill-star text-star" aria-hidden /> Rating from real trips
                  </p>
                </div>
              </div>
              <div className="mt-5 rounded-2xl bg-cream p-4 text-center">
                <p className="text-xs font-bold uppercase tracking-widest text-muted">Your trip code</p>
                <p className="mt-1 font-mono text-2xl font-extrabold tracking-widest text-ink">BLN-7K2Q</p>
              </div>
            </div>
            <div className="relative mt-4 max-w-[220px] -rotate-3 rounded-3xl bg-primary p-5 text-white shadow-2xl sm:absolute sm:-bottom-2 sm:-left-10 sm:mt-0">
              <p className="mb-1 text-xs font-bold uppercase tracking-widest opacity-80">Fare</p>
              <p className="text-lg font-bold">Cash to the driver, at the official rate</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  { title: "Pick where you're going", body: "See the official TODA fare and the booking fee before you book." },
  { title: "Pay the booking fee", body: "Online with GCash or Maya. Credit from a cancelled trip is used first." },
  { title: "Your driver accepts", body: "The next driver in the terminal line gets your ride, and you see who is coming." },
  { title: "Ride and pay the fare", body: "Show your trip code to start. Pay the fare in cash when you arrive." },
] as const;

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 bg-white px-4 py-20 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-7xl">
        <div className="mb-14 max-w-xl">
          <h2 className="mb-4 text-3xl font-extrabold tracking-tight sm:text-4xl">How a ride works</h2>
          <p className="text-muted">Four steps, with the money rule kept simple: only the booking fee is paid online.</p>
        </div>
        <ol className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-[2rem] border border-line bg-cream/60 p-8">
              <span className="mb-6 flex size-10 items-center justify-center rounded-full bg-primary font-extrabold text-white">{i + 1}</span>
              <h3 className="mb-2 text-lg font-bold">{s.title}</h3>
              <p className="text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function AppCta() {
  return (
    <section id="app" className="scroll-mt-20 px-4 py-20 sm:px-6 sm:py-24">
      <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[3rem] bg-primary p-10 sm:rounded-[4rem] sm:p-16 lg:p-24">
        <div aria-hidden className="absolute inset-0 opacity-10">
          <div className="grid -translate-y-20 rotate-12 grid-cols-6 gap-4">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="h-96 w-full rounded-full bg-white" />
            ))}
          </div>
        </div>
        <div className="relative z-10 text-center">
          <h2 className="mb-6 text-4xl font-extrabold tracking-tight text-white sm:mb-8 sm:text-5xl lg:text-6xl">
            Your Bolinao trip <br /> starts here
          </h2>
          <p className="mx-auto mb-10 max-w-2xl text-lg text-white/85 sm:text-xl">
            Kadao is a working demo today, getting ready for its pilot in Bolinao. The Android app comes first; the store link will be here when it is published.
          </p>
          <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
            <span className="flex items-center gap-3 rounded-2xl bg-white px-7 py-4 text-ink">
              <Smartphone size={28} aria-hidden />
              <span className="text-left">
                <span className="block text-[10px] font-bold uppercase leading-none">Android</span>
                <span className="block text-lg font-bold leading-tight">Coming soon</span>
              </span>
            </span>
            <Link href="/sign-in" className="flex items-center gap-2 rounded-2xl border-2 border-white/70 px-7 py-4 font-bold text-white transition-colors hover:bg-white/10">
              Sign in <ChevronRight size={18} aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
