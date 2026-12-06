import {
  AlertTriangle,
  Building2,
  Car,
  ChevronRight,
  Hash,
  Map as MapIcon,
  Navigation,
  Route,
  ShieldCheck,
  Smartphone,
  Star,
  Users,
  Utensils,
} from "lucide-react";
import Image from "next/image";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { Badge } from "@/components/ui/badge";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

import { FareCheck } from "./fare-check";

/**
 * Public landing page (from the Superdesign draft "Kadao - Bolinao Local Travel Platform").
 * Every claim here must be true of the product today: no invented numbers, reviews or store links.
 */
export function LandingPage() {
  return (
    <>
      <Hero />
      <section id="fares" className="bg-cream px-4 py-10 sm:px-6" aria-labelledby="fare-heading">
        <div className="mx-auto max-w-4xl">
          <h2 id="fare-heading" className="mb-4 text-2xl font-extrabold tracking-tight text-ink">Check your TODA fare</h2>
          <FareCheck />
        </div>
      </section>
      <Services />
      <Safety />
      <HowItWorks />
      <AppCta />
    </>
  );
}

const HERO_SERVICES = [
  { label: "Rides", href: "/dashboard/book", icon: Car, tone: "bg-primary/20" },
  { label: "Stays", href: "/resorts", icon: Building2, tone: "bg-accent/70" },
  { label: "Food preorder", href: "/restaurants", icon: Utensils, tone: "bg-pink" },
  { label: "Local guides", href: "/guides", icon: MapIcon, tone: "bg-cream" },
  { label: "Tours", href: "/discover#tours", icon: Route, tone: "bg-accent/50" },
] as const;

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-cream text-ink" aria-labelledby="hero-title">
      <Image
        src="/landing/bolinao-coast.webp"
        alt=""
        fill
        preload
        sizes="100vw"
        className="-z-20 object-cover object-[72%_center]"
      />
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,#FFF4F4_0%,#FFF4F4_53%,#FFD6E0e8_65%,transparent_88%)] lg:bg-[linear-gradient(180deg,#FFF4F4e8,transparent_26%),linear-gradient(90deg,#FFF4F4_2%,#FFF4F4fa_30%,#FFD6E0dc_42%,#BDB2FF50_57%,transparent_72%)]" />
      <div className="mx-auto max-w-7xl px-5 pb-[clamp(11rem,42vw,20rem)] pt-24 sm:px-8 sm:pt-32 lg:flex lg:min-h-[min(48rem,100svh)] lg:items-center lg:pb-24 lg:pt-36">
        <div className="max-w-xl">
          <Badge className="mb-4 gap-2 bg-pink/80 px-3 py-1.5 font-extrabold tracking-wide sm:text-sm">
            <span className="size-2 rounded-full bg-primary" aria-hidden /> Starting in Bolinao, Pangasinan
          </Badge>
          <h1 id="hero-title" className="text-[clamp(2.6rem,5.25vw,5.35rem)] font-extrabold leading-[0.98] tracking-[-0.065em]">
            Plan less.<br /><span className="text-primary">Travel more.</span>
          </h1>
          <p className="mt-5 max-w-md text-base font-medium leading-relaxed text-ink/80 sm:mt-6 sm:text-lg">
            Book local rides, stays, meals and guided experiences in one place. Spend more of your trip exploring.
          </p>
          <nav aria-label="Explore Kadao services" className="mt-6">
            <ul className="grid max-w-[27rem] grid-cols-5 gap-2 sm:gap-3">
              {HERO_SERVICES.map(({ label, href, icon: Icon, tone }) => (
                <li key={href}>
                  <Link href={href} className="group flex h-full flex-col items-center gap-2 rounded-input text-center text-[11px] font-bold leading-tight sm:text-xs">
                    <span className={`grid size-11 place-items-center rounded-input transition group-hover:brightness-95 sm:size-13 ${tone}`}>
                      <Icon size={22} aria-hidden />
                    </span>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <Link href="/discover" className={cn(btn.primary, "mt-7 inline-flex min-h-12 items-center gap-2 px-5 py-3 shadow-cta transition-colors sm:px-6 sm:text-base md:min-h-12")}>
            <Navigation size={18} aria-hidden /> Explore with Kadao <ChevronRight size={18} aria-hidden />
          </Link>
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
            <Link href="/sign-in" className="flex items-center gap-2 rounded-input border-2 border-white/70 px-7 py-4 font-bold text-white transition-colors hover:bg-white/10">
              Sign in <ChevronRight size={18} aria-hidden />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
