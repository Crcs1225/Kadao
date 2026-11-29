import { SiteFooter } from "@/features/site/site-footer";
import { SiteHeader } from "@/features/site/site-header";
import { Blob } from "@/features/site/site-parts";

/** Public site: landing, Discover, Resorts, Guides and About share this header and footer. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <SiteHeader />
      <main className="relative isolate flex-1 overflow-x-clip bg-cream">
        <Blob className="-right-24 -top-48 bg-[radial-gradient(circle,var(--color-pink)_0%,transparent_70%)]" />
        <Blob className="-left-24 top-[60rem] bg-[radial-gradient(circle,var(--color-accent)_0%,transparent_70%)]" />
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
