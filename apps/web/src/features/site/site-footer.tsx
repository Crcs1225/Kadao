import { MapPin } from "lucide-react";
import Link from "next/link";

import { LEGAL_LINKS, SUPPORT_EMAIL } from "./legal-pages";
import { Logo, SITE_NAV } from "./site-nav";

export function SiteFooter() {
  return (
    <footer className="bg-white px-4 pb-10 pt-20 sm:px-6">
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-12 border-b border-line pb-14 sm:grid-cols-2 md:grid-cols-5">
          <div className="sm:col-span-2">
            <div className="mb-6">
              <Logo />
            </div>
            <p className="max-w-xs text-muted">The all-in-one local travel platform: rides, stays, food and guides. A brand of KBITSolutions, started in Bolinao, Pangasinan.</p>
            <p className="mt-4 text-sm text-muted"><Link href="/contact" className="font-semibold text-primary hover:underline">Contact us</Link> · <a href={`mailto:${SUPPORT_EMAIL}`} className="font-semibold text-primary hover:underline">{SUPPORT_EMAIL}</a></p>
          </div>
          <nav aria-label="Explore">
            <h2 className="mb-5 font-bold">Explore</h2>
            <ul className="space-y-3">
              {SITE_NAV.map((n) => (
                <li key={n.href}>
                  <Link href={n.href} className="text-muted transition-colors hover:text-primary">
                    {n.label}
                  </Link>
                </li>
              ))}
              <li><Link href="/weekend-guide" className="text-muted transition-colors hover:text-primary">Bolinao Weekend Guide</Link></li>
            </ul>
          </nav>
          <nav aria-label="For partners">
            <h2 className="mb-5 font-bold">For partners</h2>
            <ul className="space-y-3">
              <li><Link href="/partners" className="font-semibold text-primary">Become a partner</Link></li>
              <li><Link href="/contact" className="text-muted transition-colors hover:text-primary">Contact us</Link></li>
              <li><Link href="/sign-in" className="text-muted transition-colors hover:text-primary">Dispatcher</Link></li>
              <li><Link href="/sign-in" className="text-muted transition-colors hover:text-primary">Resort dashboard</Link></li>
              <li><Link href="/sign-in" className="text-muted transition-colors hover:text-primary">LGU and admin</Link></li>
            </ul>
          </nav>
          <nav aria-label="Legal">
            <h2 className="mb-5 font-bold">Legal</h2>
            <ul className="space-y-3">
              {LEGAL_LINKS.map((l) => <li key={l.href}><Link href={l.href} className="text-muted transition-colors hover:text-primary">{l.label}</Link></li>)}
            </ul>
          </nav>
        </div>
        <div className="flex flex-col items-center justify-between gap-4 pt-8 text-sm text-faint md:flex-row">
          <p>© 2026 KBITSolutions. Kadao is a brand of KBITSolutions. All rights reserved.</p>
          <p className="flex items-center gap-2">
            <MapPin size={16} aria-hidden /> Bolinao, Pangasinan · English (Philippines)
          </p>
        </div>
      </div>
    </footer>
  );
}
