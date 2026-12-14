import { PARTNER_FORMS, PARTNER_KINDS } from "@kadao/core";
import Link from "next/link";

import { Band, PageHero } from "@/features/site/site-parts";

import { KIND_LOOK } from "./partner-kinds";
import type { LeadKind } from "./lead-kinds";
import { RequestAccessForm } from "./request-access-form";

const STEPS = [
  { title: "Send the request form", body: "Your name, mobile number and what you do. No account needed." },
  { title: "Kadao calls you back", body: "We check your papers with you, by phone or in person." },
  { title: "We set up your account", body: "We send you an invite or make your account, and your dashboard is ready." },
];

/** Public page: who can work with Kadao and how to start. */
export function PartnersSitePage({ kind }: { kind?: LeadKind }) {
  return (
    <>
      <PageHero eyebrow="Become a partner" title="Earn with visitors." accent="Work with Kadao.">
        <p>Drivers, guides, resorts and restaurants of Bolinao: apply online and get bookings in one place.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="#request" className="inline-flex min-h-12 items-center rounded-full bg-primary px-7 font-bold text-white shadow-cta">Request access</Link>
          <Link href="/sign-in?staff=1" className="inline-flex min-h-12 items-center rounded-full border border-line bg-white px-7 font-bold text-ink">I have a partner account</Link>
        </div>
      </PageHero>
      <Band title="What you can be">
        <ul className="grid gap-5 sm:grid-cols-2">
          {PARTNER_KINDS.map((kind) => {
            const { icon: Icon, tint } = KIND_LOOK[kind];
            return (
              <li key={kind} className="rounded-[2rem] border border-line p-6">
                <span className={`grid size-14 place-items-center rounded-2xl ${tint}`}><Icon size={26} aria-hidden /></span>
                <h3 className="mt-4 text-xl font-bold">{PARTNER_FORMS[kind].title}</h3>
                <p className="mt-1 text-muted">{PARTNER_FORMS[kind].intro}</p>
                <p className="mt-3 text-sm"><b>Have ready:</b> {PARTNER_FORMS[kind].need}</p>
              </li>
            );
          })}
        </ul>
        <p className="mt-6 text-sm text-muted">Boat operators are welcome too. Coming soon: <Link href="/rentals" className="font-semibold text-primary hover:underline">vehicle rentals</Link> and <Link href="/entertainment" className="font-semibold text-primary hover:underline">bands and entertainment</Link>. You can already send your request.</p>
      </Band>
      <Band id="request" title="Request access" intro="Drivers, boat operators, guides and businesses don't sign up themselves: send this form and Kadao sets up your account with you.">
        <RequestAccessForm initialKind={kind} />
      </Band>
      <Band title="How it works" tint="bg-transparent">
        <ol className="grid gap-5 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-[2rem] bg-white p-6 shadow-soft">
              <span className="grid size-10 place-items-center rounded-full bg-primary font-extrabold text-white" aria-hidden>{i + 1}</span>
              <h3 className="mt-4 font-bold">{s.title}</h3>
              <p className="mt-1 text-sm text-muted">{s.body}</p>
            </li>
          ))}
        </ol>
      </Band>
    </>
  );
}
