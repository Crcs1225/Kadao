import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";

import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { Toaster } from "@/components/ui/sonner";
import { ModalGuard } from "@/components/ui/modal-guard";
import { OfflineBanner } from "@/components/ui/offline-banner";
import { PageLoading } from "@/components/ui/loading";
import { ADSENSE_CLIENT } from "@/lib/adsense";
import { publicSiteUrl } from "@/lib/site-url";
import { SourceCapture } from "@/lib/lead-tracking";

import "./globals.css";
import { TooltipProvider } from "@/components/ui/tooltip";

// Kept in the repo (SIL Open Font License, fonts/OFL.txt). Downloaded from Google during a build, the server and browser
// halves once got different answers, and kadao.app opened in the system font.
const jakarta = localFont({
  src: "./fonts/plus-jakarta-sans.woff2",
  variable: "--font-jakarta",
  weight: "200 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kadao",
  description: "Rides, tours, stays and restaurants in Bolinao, and the consoles that run them.",
  applicationName: "Kadao",
  // Shows Google that this site is ours. It loads nothing: ads are only on the blog (features/blog/blog-ads.tsx).
  other: { "google-adsense-account": ADSENSE_CLIENT },
  metadataBase: publicSiteUrl(),
  openGraph: { type: "website", siteName: "Kadao", title: "Kadao | Explore Bolinao", description: "Discover rides, tours, stays, restaurants and local guides in Bolinao.", images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Kadao" }] },
  twitter: { card: "summary", title: "Kadao | Explore Bolinao", description: "Discover rides, tours, stays, restaurants and local guides in Bolinao.", images: ["/icon-512.png"] },
};

export const viewport: Viewport = { themeColor: "#3a86ff" };

/** No session here: each area adds AuthBoundary in its own layout, so the landing page can be served from cache. */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<PageLoading fullScreen />}>
          <TooltipProvider delayDuration={300}><ConfirmProvider>{children}</ConfirmProvider></TooltipProvider>
        </Suspense>
        <Suspense fallback={null}><ModalGuard /></Suspense>
        <Toaster />
        <OfflineBanner />
        <SourceCapture />
      </body>
    </html>
  );
}
