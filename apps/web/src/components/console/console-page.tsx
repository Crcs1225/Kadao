import type { WebRole } from "@kadao/core";

import { consoleFor } from "@/lib/consoles";

export function ConsolePage({ role, children }: { role: WebRole; children?: React.ReactNode }) {
  const info = consoleFor(role);
  return (
    <div className="max-w-3xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{info.title}</h1>
        <p className="text-zinc-600 dark:text-zinc-400">{info.summary}</p>
      </header>
      <section className="rounded-lg border border-black/10 p-4 dark:border-white/10">
        <h2 className="mb-2 font-medium">Planned features</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {info.features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      </section>
      {children}
    </div>
  );
}
