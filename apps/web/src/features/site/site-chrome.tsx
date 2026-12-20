import type { ReactNode } from "react";

import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { Blob } from "./site-parts";
import { AnalyticsSettings } from "./analytics-settings";

/** Header, background and footer of the public site. */
export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="relative isolate flex-1 overflow-x-clip bg-cream">
        <Blob className="-right-24 -top-48 bg-[radial-gradient(circle,var(--color-pink)_0%,transparent_70%)]" />
        <Blob className="-left-24 top-[60rem] bg-[radial-gradient(circle,var(--color-accent)_0%,transparent_70%)]" />
        {children}
      </main>
      <SiteFooter />
      <AnalyticsSettings banner />
    </div>
  );
}
