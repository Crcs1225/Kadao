/** Building blocks shared by the public pages (landing, Discover, Resorts, Guides, About). */

/** The tenant the public site describes (Bolinao is the first town on Kadao). */
export { TENANT } from "@/lib/tenant";

export function Blob({ className }: { className: string }) {
  return <div aria-hidden className={`pointer-events-none absolute -z-10 size-[500px] opacity-60 blur-[80px] ${className}`} />;
}

/** Hero for an inner page: eyebrow, big title with a gradient word, one paragraph. */
export function PageHero({ eyebrow, title, accent, children }: { eyebrow: string; title: string; accent: string; children: React.ReactNode }) {
  return (
    <section className="relative px-4 pb-12 pt-12 sm:px-6 sm:pb-16 sm:pt-20">
      <div className="mx-auto max-w-7xl">
        <p className="mb-5 inline-flex rounded-full border border-accent/30 bg-accent/20 px-4 py-2 text-xs font-bold uppercase tracking-wider text-primary sm:text-sm">{eyebrow}</p>
        <h1 className="max-w-3xl text-4xl font-extrabold leading-[1.05] tracking-tight text-ink sm:text-6xl">
          {title} <span className="bg-gradient-to-br from-primary to-accent bg-clip-text text-transparent">{accent}</span>
        </h1>
        <div className="mt-6 max-w-2xl text-lg leading-relaxed text-muted">{children}</div>
      </div>
    </section>
  );
}

/** A white band with a heading, used for the main content blocks of inner pages. */
export function Band({ id, title, intro, tint = "bg-white", children }: { id?: string; title: string; intro?: string; tint?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={`scroll-mt-20 px-4 py-16 sm:px-6 sm:py-20 ${tint}`}>
      <div className="mx-auto max-w-7xl">
        <div className="mb-10 max-w-2xl">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h2>
          {intro ? <p className="mt-4 text-muted">{intro}</p> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

export function AppNote() {
  return (
    <div className="mx-4 mb-20 max-w-7xl rounded-[2.5rem] bg-primary p-8 text-center text-white sm:mx-6 sm:p-12 xl:mx-auto">
      <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Book it in the Kadao app</h2>
      <p className="mx-auto mt-3 max-w-xl text-white/85">Kadao is getting ready for its pilot in Bolinao. The Android app comes first; the store link will be on the home page when it is published.</p>
    </div>
  );
}
