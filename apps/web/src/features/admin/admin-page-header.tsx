import type { ReactNode } from "react";

export function AdminPageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-4 py-3 sm:px-8 lg:sticky lg:top-0 lg:z-40 lg:min-h-20">
      <h1 className="min-w-0 break-words text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{title}</h1>
      {children}
    </header>
  );
}
