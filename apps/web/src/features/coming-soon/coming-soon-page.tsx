import Link from "next/link";

import { Band, PageHero } from "@/features/site/site-parts";

import { NotifyForm } from "./notify-form";
import { COMING_SOON, type ComingSoonService } from "./services";
import { btn } from "@/components/ui/button-styles";
import { cn } from "@/lib/cn";

/** Public page for a service that is coming soon: tourists ask to be told, businesses ask to join. */
export function ComingSoonPage({ service }: { service: ComingSoonService }) {
  const s = COMING_SOON[service];
  return (
    <>
      <PageHero eyebrow={`${s.label} · Coming soon`} title={s.title} accent={s.accent}>
        <p>{s.line}</p>
        <p lang="fil" className="mt-2 text-base">{s.fil}</p>
      </PageHero>
      <Band id="notify" title="Tell me when it opens" intro="Leave your email and we'll send you one email when it's ready. No account needed.">
        <div className="max-w-xl"><NotifyForm service={service} /></div>
      </Band>
      <Band title="Have something to offer?" tint="bg-transparent" intro={s.partnerLine}>
        <Link href={`/partners?kind=${s.partnerKind}#request`} className={cn(btn.primary, "min-h-12 px-7 shadow-cta md:min-h-12")}>{s.partnerCta}</Link>
      </Band>
    </>
  );
}
