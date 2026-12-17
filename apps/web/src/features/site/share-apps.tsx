"use client";

import type { ShareApp } from "@kadao/core";
import { Mail } from "lucide-react";
import { useSyncExternalStore } from "react";

import { FacebookLogo, ShareAppLogo, XLogo } from "@/components/ui/social-icons";

const never = () => () => undefined;
const isPhone = () => window.matchMedia("(pointer: coarse)").matches;

/** Phones and tablets, known only in the browser. `sheet`: their share sheet lists Instagram, TikTok and other installed apps. */
export function usePhoneShare() {
  const phone = useSyncExternalStore(never, isPhone, () => false);
  const sheet = useSyncExternalStore(never, () => isPhone() && typeof navigator.share === "function", () => false);
  return { phone, sheet };
}

export function ShareIcon({ app, size = 20 }: { app: ShareApp; size?: number }) {
  if (app === "facebook") return <FacebookLogo size={size} />;
  if (app === "x") return <XLogo size={size} />;
  if (app === "email") return <Mail size={size} className="text-primary" aria-hidden />;
  return <ShareAppLogo app={app} size={size} />;
}

/** Websites open in a new tab; app and mail links must not, or they leave an empty tab behind. */
export const shareTarget = (href: string) => (href.startsWith("https:") ? { target: "_blank", rel: "noopener noreferrer" } : {});
