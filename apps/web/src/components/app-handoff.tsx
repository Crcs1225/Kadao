"use client";

import { MapPin, Smartphone } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** The mobile app's URL scheme (apps/mobile/app.json → expo.scheme). */
const APP_SCHEME = process.env.NEXT_PUBLIC_APP_SCHEME ?? "bolinao";

/**
 * Landing page of an emailed link (email check or password reset).
 *
 * The link only works on the device that asked for it: the app keeps a secret for it,
 * and this browser does not have it. So the page passes the code on to the app.
 */
export function AppHandoff({ appPath, title, body }: { appPath: string; title: string; body: string }) {
  const code = useSearchParams().get("code");
  const appLink = code ? `${APP_SCHEME}://${appPath}?code=${encodeURIComponent(code)}` : null;

  useEffect(() => {
    // On the phone that has the app, open it straight away. Elsewhere nothing happens and the page stays.
    if (appLink && /Android|iPhone|iPad/i.test(navigator.userAgent)) window.location.href = appLink;
  }, [appLink]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-cream p-4">
      <section className="w-full max-w-md rounded-card border border-line bg-white p-6 text-center shadow-soft">
        <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <MapPin />
        </div>
        <h1 className="text-xl font-extrabold text-ink">{title}</h1>
        {appLink ? (
          <>
            <p className="mt-2 text-sm text-muted">{body}</p>
            <a href={appLink} className="mt-5 inline-flex items-center gap-2 rounded-input bg-primary px-5 py-3 font-bold text-white shadow-cta">
              <Smartphone size={18} /> Open in the Bolinao app
            </a>
            <p className="mt-4 text-xs text-faint">
              Open this email on the phone where you use the app. The link stops working after a while; if it has expired, ask for a new one in the app.
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-danger">This link is incomplete. Open the latest email from Bolinao Travel again.</p>
        )}
      </section>
    </main>
  );
}
