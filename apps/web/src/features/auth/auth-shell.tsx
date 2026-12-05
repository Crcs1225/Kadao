import Image from "next/image";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { AppIcon } from "@/components/ui/app-icon";
import { Card } from "@/components/ui/card";

function Brand({ light = false }: { light?: boolean }) {
  return <Link href="/" className={`inline-flex w-fit items-center gap-3 text-xl font-extrabold tracking-tight ${light ? "text-white" : "text-ink"}`}><AppIcon size={38} /> Kadao</Link>;
}

export function AuthShell({ layout, children }: { layout: "login" | "signup" | "recovery"; children: ReactNode }) {
  return (
    <main className={`min-h-dvh flex-1 bg-cream ${layout === "login" ? "lg:grid lg:grid-cols-[2fr_3fr]" : ""}`}>
      {layout === "login" && (
        <aside className="relative isolate hidden overflow-hidden bg-primary lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
          <Image priority src="/landing/hero-beach.jpg" alt="" fill sizes="40vw" className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-b from-blue-950/80 via-blue-950/25 to-blue-950/90" />
          <div className="relative"><Brand light /></div>
          <div className="relative space-y-3 text-white">
            <p className="max-w-md text-5xl font-extrabold tracking-tight">Discover Bolinao with Kadao</p>
            <p className="max-w-sm text-base text-white/90">Book local rides, tours, stays and meals in one place.</p>
          </div>
        </aside>
      )}
      <div className="mx-auto flex w-full max-w-6xl flex-col justify-center gap-6 px-4 py-8 sm:px-8 sm:py-12">
        <div className={layout === "login" ? "mx-auto lg:hidden" : layout === "signup" ? "mx-auto" : ""}><Brand /></div>
        <div className={layout === "recovery" ? "grid items-start gap-8 md:grid-cols-[1fr_1.65fr] md:gap-12" : ""}>
          {layout === "recovery" && (
            <aside className="hidden space-y-4 pt-10 md:block">
              <span className="grid size-14 place-items-center rounded-field bg-primary-soft text-blue-800"><ShieldCheck aria-hidden="true" /></span>
              <p className="text-4xl font-extrabold tracking-tight">Secure your account</p>
              <p className="text-sm leading-relaxed text-muted">Verify your email to choose a new password. The reset signs out your other sessions.</p>
            </aside>
          )}
          <Card className={`mx-auto w-full space-y-6 rounded-card-lg p-5 shadow-soft sm:p-8 ${layout === "login" ? "max-w-md" : "max-w-2xl"}`}>{children}</Card>
        </div>
        <footer className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold text-muted">
          <Link href="/">Home</Link><Link href="/terms">Terms</Link><Link href="/privacy">Privacy</Link>
        </footer>
      </div>
    </main>
  );
}

export function AuthHeading({ title, children }: { title: string; children: ReactNode }) {
  return <header className="space-y-2"><h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h1><p className="text-sm leading-relaxed text-muted">{children}</p></header>;
}

export function AuthSteps({ current, steps }: { current: number; steps: string[] }) {
  return (
    <ol aria-label="Progress" className="grid grid-cols-3 gap-2">
      {steps.map((step, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} className="space-y-2 text-xs font-semibold text-muted">
          <span aria-hidden="true" className={`block h-1.5 rounded-full ${index <= current ? "bg-primary" : "bg-line"}`} />
          <span className={index === current ? "text-ink" : ""}>{step}</span>
        </li>
      ))}
    </ol>
  );
}
