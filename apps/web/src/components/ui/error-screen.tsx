import Link from "next/link";
import type { ReactNode } from "react";

import { AppIcon } from "@/components/ui/app-icon";

/** Full-page message for errors and missing pages, with a way back. */
export function ErrorScreen({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-lg flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <AppIcon size={72} />
      <h1 className="text-2xl font-extrabold text-ink">{title}</h1>
      <div className="text-sm text-muted">{children}</div>
      <div className="flex flex-wrap justify-center gap-3">
        {action}
        <Link href="/" className="inline-flex min-h-11 items-center rounded-full border border-line px-5 text-sm font-bold text-ink">Go to the home page</Link>
      </div>
    </main>
  );
}
