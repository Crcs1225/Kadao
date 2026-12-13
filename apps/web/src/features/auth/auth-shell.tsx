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
  const split = layout === "login";
  const recovery = layout === "recovery";

  return (
    <main className={`min-h-dvh flex-1 bg-cream ${split ? "lg:grid lg:grid-cols-[2fr_3fr]" : ""}`}>
      {split && (
        <aside className="relative isolate hidden overflow-hidden bg-primary lg:flex lg:flex-col lg:justify-between lg:p-10 xl:p-14">
          <Image src="/landing/auth-bolinao.webp" alt="" fill sizes="40vw" className="object-cover" />
          <div className="absolute inset-0 bg-linear-to-b from-blue-950/85 via-blue-950/20 to-blue-950/90" />
          <div className="relative"><Brand light /></div>
          <div className="relative space-y-3 text-white">
            <p className="max-w-md text-5xl font-extrabold tracking-tight">Welcome to Kadao</p>
            <p className="max-w-sm text-base text-white/90">One account for your trips and bookings.</p>
          </div>
        </aside>
      )}
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col justify-center gap-6 px-4 py-8 sm:px-8 sm:py-12">
        <div className={split ? "mx-auto lg:hidden" : recovery ? "mx-auto md:mx-0" : "mx-auto"}><Brand /></div>
        <div className={recovery ? "grid items-start gap-8 md:grid-cols-[1fr_1.65fr] lg:gap-12" : ""}>
          {recovery && (
            <aside className="hidden space-y-4 pt-8 md:block">
              <span className="grid size-14 place-items-center rounded-field bg-primary-soft text-ink"><ShieldCheck aria-hidden /></span>
              <p className="text-3xl font-extrabold tracking-tight text-ink lg:text-4xl">Secure your account</p>
              <p className="max-w-xs text-sm leading-relaxed text-muted">Verify your email to set a new password.</p>
            </aside>
          )}
          <Card className={`mx-auto w-full space-y-6 rounded-card-lg p-5 shadow-soft sm:p-8 ${split ? "max-w-md" : "max-w-2xl"}`}>{children}</Card>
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
    <ol aria-label="Progress" className={`grid gap-2 ${steps.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
      {steps.map((step, index) => (
        <li key={step} aria-current={index === current ? "step" : undefined} className="space-y-2 text-xs font-semibold text-muted">
          <span aria-hidden="true" className={`block h-1.5 rounded-full ${index <= current ? "bg-primary" : "bg-line"}`} />
          <span className={index === current ? "text-ink" : ""}>{step}</span>
        </li>
      ))}
    </ol>
  );
}
