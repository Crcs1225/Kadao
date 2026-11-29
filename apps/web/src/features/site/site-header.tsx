"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Logo, SITE_NAV } from "./site-nav";

/** Public site header: page links, staff sign-in and the app call-to-action. Phones get a menu. */
export function SiteHeader() {
  const pathname = usePathname();
  const [menu, setMenu] = useState<{ open: boolean; at: string }>({ open: false, at: pathname });
  const open = menu.open && menu.at === pathname;
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-50 border-b border-line bg-white">
      <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:h-20 sm:px-6" aria-label="Main">
        <Logo />
        <div className="hidden items-center gap-10 md:flex">
          {SITE_NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={`font-medium transition-colors hover:text-primary ${active(n.href) ? "text-primary" : "text-muted"}`}
            >
              {n.label}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:gap-4">
          <Link href="/sign-in" className="hidden px-3 py-2 font-semibold text-ink transition-colors hover:text-primary md:block">
            Sign in
          </Link>
          <Link href="/#app" className="hidden rounded-full bg-primary px-5 py-2.5 font-semibold text-white transition-all hover:shadow-lg hover:shadow-primary/30 sm:block">
            Get the app
          </Link>
          <button
            type="button"
            aria-expanded={open}
            aria-controls="site-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setMenu({ open: !open, at: pathname })}
            className="flex size-11 items-center justify-center rounded-xl text-ink hover:bg-cream md:hidden"
          >
            {open ? <X size={24} /> : <Menu size={24} />}
          </button>
        </div>
      </nav>
      {open ? (
        <div id="site-menu" className="border-t border-line bg-white px-4 pb-4 md:hidden">
          <ul className="py-2">
            {SITE_NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active(n.href) ? "page" : undefined}
                  className={`flex min-h-12 items-center rounded-xl px-3 font-semibold ${active(n.href) ? "bg-primary-soft text-primary" : "text-ink hover:bg-cream"}`}
                >
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex gap-3 border-t border-line pt-4">
            <Link href="/sign-in" className="flex min-h-12 flex-1 items-center justify-center rounded-full border border-line font-semibold text-ink">
              Sign in
            </Link>
            <Link href="/#app" className="flex min-h-12 flex-1 items-center justify-center rounded-full bg-primary font-semibold text-white">
              Get the app
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
