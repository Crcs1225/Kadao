import type { ReactNode } from "react";

export function AdminPageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 flex min-h-20 flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 sm:px-8">
      <h1 className="text-2xl font-extrabold tracking-tight text-ink">{title}</h1>
      {children}
    </header>
  );
}
