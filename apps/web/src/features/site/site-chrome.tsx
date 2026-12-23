import type { ReactNode } from "react";

import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";
import { AnalyticsSettings } from "./analytics-settings";

/** Header, background and footer of the public site. */
export function SiteChrome({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="relative isolate flex-1 overflow-x-clip bg-cream">
        {children}
      </main>
      <SiteFooter />
      <AnalyticsSettings banner />
    </div>
  );
}
