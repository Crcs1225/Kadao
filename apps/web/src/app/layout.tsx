import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { ClerkConvexProvider } from "@/features/auth/clerk-convex-provider";
import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import { Suspense } from "react";

import { ConfirmProvider } from "@/components/ui/confirm-dialog";
import { PageLoading } from "@/components/ui/loading";
import { publicSiteUrl } from "@/lib/site-url";
import { ConvexAuthNextjsServerProvider } from "@/lib/convex-auth";

import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Kadao",
  description: "Rides, tours, stays and restaurants in Bolinao, and the consoles that run them.",
  applicationName: "Kadao",
  metadataBase: publicSiteUrl(),
  openGraph: { type: "website", siteName: "Kadao", title: "Kadao | Explore Bolinao", description: "Discover rides, tours, stays, restaurants and local guides in Bolinao.", images: [{ url: "/icon-512.png", width: 512, height: 512, alt: "Kadao" }] },
  twitter: { card: "summary", title: "Kadao | Explore Bolinao", description: "Discover rides, tours, stays, restaurants and local guides in Bolinao.", images: ["/icon-512.png"] },
};

export const viewport: Viewport = { themeColor: "#3d8bff" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jakarta.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <Suspense fallback={<PageLoading fullScreen />}>
          <WebAuthProvider><ConfirmProvider>{children}</ConfirmProvider></WebAuthProvider>
        </Suspense>
      </body>
    </html>
  );
}

async function WebAuthProvider({ children }: { children: React.ReactNode }) {
  const legacy = <ConvexAuthNextjsServerProvider>{children}</ConvexAuthNextjsServerProvider>;
  if (process.env.KADAO_WEB_CLERK !== "true") return legacy;
  const { userId } = await auth();
  return (
    <ClerkProvider signInUrl="/sign-in/clerk" signUpUrl="/sign-up/clerk">
      {userId ? <ClerkConvexProvider>{children}</ClerkConvexProvider> : legacy}
    </ClerkProvider>
  );
}
