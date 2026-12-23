import {
  AlertTriangle,
  BookOpen,
  Building2,
  Car,
  ChevronRight,
  Hash,
  Map as MapIcon,
  Navigation,
  ShieldCheck,
  Smartphone,
  Star,
  Users,
} from "lucide-react";
import { RecommendedByKadao } from "@/features/site/recommended";
import Image from "next/image";
import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { Badge } from "@/components/ui/badge";
import { btn } from "@/components/ui/button-styles";
import { PhotoGallery } from "@/components/ui/gallery";
import { cn } from "@/lib/cn";

import { FareCheck } from "./fare-check";
import { HeroServices } from "./hero-services";

/**
 * Public landing page (from the Superdesign draft "Kadao - Bolinao Local Travel Platform").
 * Every claim here must be true of the product today: no invented numbers, reviews or store links.
 */
export function LandingPage() {
  return (
    <>
      <Hero />
      <section id="fares" className="bg-cream px-4 py-14 sm:px-6 sm:py-20" aria-labelledby="fare-heading">
        <div className="mx-auto max-w-6xl">
          <div className="mb-6 max-w-2xl sm:mb-8">
            <h2 id="fare-heading" className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">How much is my ride?</h2>
            <p className="mt-2 text-muted">Pick a stop and see Kadao&apos;s set price before you book.</p>
          </div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <FareCheck />
            <WeekendGuideCard />
          </div>
        </div>
      </section>
      <RecommendedByKadao tint="bg-cream" />
      <Services />
      <Safety />
      <HowItWorks />
      <AppCta />
    </>
  );
}

/** Real Bolinao stops (the same photos the tours use): the hero shows the town, not stock pictures. */
const HERO_PHOTOS = [
  { src: "/tour-stops/lighthouse.webp", alt: "Cape Bolinao Lighthouse", caption: "Lighthouse" },
  { src: "/tour-stops/falls.webp", alt: "Bolinao Falls", caption: "Bolinao Falls" },
  { src: "/tour-stops/patar.webp", alt: "Patar Beach in Bolinao", caption: "Patar Beach" },
  { src: "/tour-stops/st-james.webp", alt: "St. James the Great Parish Church in Bolinao", caption: "St. James Church" },
  { src: "/tour-stops/poblacion.webp", alt: "Bolinao town proper", caption: "Poblacion" },
] as const;

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-cream text-ink" aria-labelledby="hero-title">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(to_right,#BDB2FF_1px,transparent_1px),linear-gradient(to_bottom,#BDB2FF_1px,transparent_1px)] bg-[size:3rem_3rem] opacity-30 [mask-image:radial-gradient(ellipse_70%_60%_at_70%_45%,#000_55%,transparent_100%)]" />
      <div aria-hidden className="absolute -right-24 top-1/3 -z-10 size-[28rem] rounded-full bg-pink/60 blur-3xl" />
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 pb-20 pt-24 sm:px-8 sm:pt-32 lg:min-h-[min(48rem,100svh)] lg:grid-cols-[minmax(0,36rem)_1fr] lg:gap-6 lg:pb-24 lg:pt-36">
        <div className="max-w-xl">
          <Badge className="mb-4 gap-2 bg-pink/80 px-3 py-1.5 font-extrabold tracking-wide sm:text-sm">
            <span className="size-2 rounded-full bg-primary" aria-hidden /> Now live in Bolinao, Pangasinan
          </Badge>
          <h1 id="hero-title" className="text-[clamp(2.6rem,5.25vw,5.35rem)] font-extrabold leading-[0.98] tracking-[-0.065em]">
            Plan less.<br /><span className="text-primary">Travel more.</span>
          </h1>
          <p className="mt-5 max-w-md text-base font-medium leading-relaxed text-ink/80 sm:mt-6 sm:text-lg">
            Rides at a set price, resorts you can check, food ready when you arrive and local guides: your whole Bolinao trip in one app.
          </p>
          <HeroServices />
          <Link href="/discover" className={cn(btn.primary, "mt-7 inline-flex min-h-12 items-center gap-2 px-5 py-3 shadow-cta transition-colors sm:px-6 sm:text-base md:min-h-12")}>
            <Navigation size={18} aria-hidden /> Plan my Bolinao trip <ChevronRight size={18} aria-hidden />
          </Link>
        </div>
        <PhotoGallery photos={HERO_PHOTOS} className="pb-10 sm:pb-14" />
      </div>
    </section>
  );
}

function WeekendGuideCard() {
  return (
    <Link href="/weekend-guide" className="group relative isolate flex min-h-72 flex-col justify-end overflow-hidden rounded-section p-6 text-white shadow-[0_24px_60px_-30px_rgb(17_24_39/0.5)]">
      <Image src="/landing/bolinao-coast.webp" alt="" fill sizes="(min-width: 1024px) 400px, 100vw" className="-z-20 object-cover transition-transform duration-500 group-hover:scale-105" />
      <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,transparent_15%,rgb(17_24_39/0.82)_100%)]" />
      <Badge className="mb-auto w-fit gap-1.5 bg-pink px-3 py-1 font-extrabold text-on-pink"><BookOpen size={14} aria-hidden /> Free guide</Badge>
      <h3 className="mt-16 text-2xl font-extrabold tracking-tight">Bolinao Weekend Guide</h3>
      <p className="mt-1 text-sm text-white/85">A two-day itinerary with a sample budget.</p>
      <span className={cn(btn.outline, "mt-4 w-fit border-white px-4 group-hover:bg-cream md:min-h-11")}>
        Get the guide <ChevronRight size={16} aria-hidden />
      </span>
    </Link>
  );
}

const SERVICES = [
  {
    id: "rides",
    icon: Car,
    title: "Quick rides",
    body: "A verified driver takes you, and only you. You see Kadao's set price before you book.",
    tint: "bg-cream",
    href: "/discover",
    cta: "See destinations and fares",
  },
  {
    id: "tours",
    icon: MapIcon,
    title: "Multi-stop tours",
    body: "Patar Beach, the lighthouse, Enchanted Cave and more in one day ride, on a suggested route. Extra time is charged only if you confirm it.",
    tint: "bg-primary-soft",
    href: "/discover#tours",
    cta: "View suggested routes",
  },
  {
    id: "resorts",
    icon: Building2,
    title: "Resorts you can check",
    body: "A Verified badge marks resorts whose business permit Kadao checked. Request a stay or send an inquiry.",
    tint: "bg-[#F3E8FF]",
    href: "/resorts",
    cta: "Browse resorts",
  },
  {
    id: "drivers",
    icon: Users,
    title: "Fair for drivers",
    body: "Bookings go to online drivers in turn. Drivers without a smartphone get offers through the dispatcher.",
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
          <p className="text-muted">From a quick ride across town to a full day of beaches and caves, Kadao connects you with Bolinao&apos;s verified drivers and resorts.</p>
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
  { icon: ShieldCheck, tone: "text-success", title: "Verified drivers", body: "Every driver is checked by Kadao (license and vehicle papers) and under contract before they receive bookings." },
  { icon: AlertTriangle, tone: "text-danger", title: "SOS on every trip", body: "Share your location in one tap, or call 911 and local emergency numbers from the app." },
  { icon: Hash, tone: "text-primary", title: "Ride QR", body: "Your trip starts only when your driver scans your QR, so you always ride with the driver assigned to you." },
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
              <p className="mb-1 text-xs font-bold uppercase tracking-widest opacity-80">Price</p>
              <p className="text-lg font-bold">Set by Kadao, paid online before the ride</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const STEPS = [
  { title: "Pick where you're going", body: "See the full price before you book, and pay it online." },
  { title: "Pay online", body: "The whole price with GCash or Maya. Credit from a cancelled trip is used first." },
  { title: "Your driver accepts", body: "A driver takes your ride, even days ahead, and you see who is coming." },
  { title: "Ride, no cash needed", body: "Show your ride QR to start. The ride is private: no other passengers." },
] as const;

function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 bg-white px-4 py-20 sm:px-6 sm:py-24">
      <div className="mx-auto max-w-7xl">
        <div className="mb-14 max-w-xl">
          <h2 className="mb-4 text-3xl font-extrabold tracking-tight sm:text-4xl">How a ride works</h2>
          <p className="text-muted">Four steps, with the money rule kept simple: you pay Kadao online, the driver collects nothing.</p>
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
