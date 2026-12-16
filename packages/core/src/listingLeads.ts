/**
 * Free listings (decided 2026-12-13): resorts and restaurants that are not Kadao partners yet are
 * listed with their own socials. Each time a tourist opens one or taps a contact link, Kadao counts
 * it with where the tourist came from (UTM tags or the referring site), so the team can show a
 * business the guests Kadao sent before asking it to partner.
 */

export const CONTACT_CHANNELS = ["facebook", "instagram", "website", "phone"] as const;
export type ContactChannel = (typeof CONTACT_CHANNELS)[number];

export const CONTACT_LABEL: Record<ContactChannel, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  website: "Website",
  phone: "Call",
};

export const LEAD_LISTING_KINDS = ["resort", "restaurant"] as const;
export type LeadListingKind = (typeof LEAD_LISTING_KINDS)[number];

const HOSTS: Record<Exclude<ContactChannel, "phone">, RegExp | null> = {
  facebook: /^(?:(?:www|m|web)\.)?(?:facebook\.com|fb\.com|fb\.me|m\.me)$/,
  instagram: /^(?:www\.)?instagram\.com$/,
  website: null,
};

/**
 * A contact link as it will be opened, or null when it is not one Kadao will send tourists to:
 * https only, the right site for Facebook and Instagram, and no login or user data in the link.
 * A phone number becomes digits with an optional leading +.
 */
export function cleanContact(channel: ContactChannel, raw: string): string | null {
  const text = raw.trim();
  if (!text || text.length > 300) return null;
  if (channel === "phone") {
    const phone = text.replace(/[\s()-]/g, "");
    return /^(?:\+63|0)\d{9,10}$/.test(phone) ? phone : null;
  }
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname.includes(".")) return null;
  url.protocol = "https:";
  const host = url.hostname.toLowerCase();
  const allowed = HOSTS[channel];
  if (allowed && !allowed.test(host)) return null;
  if (channel !== "website" && url.pathname.replace(/\/+$/, "") === "") return null;
  return url.toString();
}

/**
 * Sites a tourist passes through on the way back to Kadao (sign-in and payment pages): never a source,
 * so returning from them keeps the post or search that brought the tourist.
 */
export const NOT_A_SOURCE = /(^|\.)(accounts\.google\.com|clerk\.[a-z.]+|[a-z0-9-]+\.clerk\.accounts\.dev|accounts\.dev|paymongo\.com|xendit\.co|gcash\.com|maya\.ph|paymaya\.com)$/;

/** Where a visit came from, as stored with each lead. Values are short, lower-case and plain. */
export interface LeadSource {
  source: string;
  medium: string;
  campaign: string | null;
}

/** A UTM value as stored: lower-case letters, digits and . _ - + only, spaces as _. Null when empty. */
export const leadTag = (value: string | null | undefined, max = 60) => {
  const t = (value ?? "").trim().toLowerCase().replace(/[^a-z0-9._\-+ ]/g, "").replace(/\s+/g, "_").slice(0, max);
  return t || null;
};

const SEARCH = /(^|\.)(google|bing|yahoo|duckduckgo|ecosia|yandex|baidu)\./;
const SOCIAL: [RegExp, string][] = [
  [/(^|\.)(facebook\.com|fb\.com|m\.me|messenger\.com)$/, "facebook"],
  [/(^|\.)instagram\.com$/, "instagram"],
  [/(^|\.)tiktok\.com$/, "tiktok"],
  [/(^|\.)reddit\.com$/, "reddit"],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, "x"],
  [/(^|\.)youtube\.com$/, "youtube"],
];

/**
 * The source of a visit: UTM tags win, then the referring site (search engine, social app or other
 * site), else "direct". `ownHost` is Kadao's own site, which is never a source.
 */
export function leadSource(utm: { source?: string | null; medium?: string | null; campaign?: string | null }, referrer: string | null, ownHost: string | null): LeadSource {
  const source = leadTag(utm.source);
  if (source) return { source, medium: leadTag(utm.medium) ?? "link", campaign: leadTag(utm.campaign, 80) };
  let host: string | null = null;
  try {
    host = referrer ? new URL(referrer).hostname.toLowerCase().replace(/^www\./, "") : null;
  } catch {
    host = null;
  }
  if (!host || (ownHost && host === ownHost.toLowerCase().replace(/^www\./, ""))) return { source: "direct", medium: "none", campaign: null };
  const engine = SEARCH.exec(host);
  if (engine) return { source: engine[2]!, medium: "organic", campaign: null };
  const social = SOCIAL.find(([re]) => re.test(host!));
  if (social) return { source: social[1], medium: "social", campaign: null };
  return { source: leadTag(host) ?? "referral", medium: "referral", campaign: null };
}

/** Apps with their own share link. Instagram and TikTok have none: the phone's share sheet reaches those. */
export const SHARE_APPS = ["facebook", "messenger", "whatsapp", "viber", "telegram", "x", "threads", "pinterest", "linkedin", "reddit", "email"] as const;
export type ShareApp = (typeof SHARE_APPS)[number];
export const SHARE_APP_LABEL: Record<ShareApp, string> = {
  facebook: "Facebook", messenger: "Messenger", whatsapp: "WhatsApp", viber: "Viber", telegram: "Telegram", x: "X",
  threads: "Threads", pinterest: "Pinterest", linkedin: "LinkedIn", reddit: "Reddit", email: "Email",
};
/** These open the installed app and do nothing without it, so they are offered on phones only. */
const PHONE_ONLY: readonly ShareApp[] = ["messenger", "viber"];

/** The apps to offer: phone-only ones on phones, Pinterest only with a picture to pin. */
export const shareApps = (on: { phone: boolean; image: boolean }) =>
  SHARE_APPS.filter((app) => (on.phone || !PHONE_ONLY.includes(app)) && (on.image || app !== "pinterest"));

/** The address that opens an app's own "share this" page, filled in. Facebook and LinkedIn read the title from the page. */
export function shareAppUrl(app: ShareApp, { url, title, image }: { url: string; title: string; image?: string | null }): string {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  const both = encodeURIComponent(`${title} ${url}`);
  switch (app) {
    case "facebook": return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "messenger": return `fb-messenger://share/?link=${u}`;
    case "whatsapp": return `https://wa.me/?text=${both}`;
    case "viber": return `viber://forward?text=${both}`;
    case "telegram": return `https://t.me/share/url?url=${u}&text=${t}`;
    case "x": return `https://x.com/intent/post?text=${t}&url=${u}`;
    case "threads": return `https://www.threads.com/intent/post?text=${t}&url=${u}`;
    case "pinterest": return `https://www.pinterest.com/pin/create/button/?url=${u}&description=${t}${image ? `&media=${encodeURIComponent(image)}` : ""}`;
    case "linkedin": return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case "reddit": return `https://www.reddit.com/submit?url=${u}&title=${t}`;
    case "email": return `mailto:?subject=${t}&body=${both}`;
  }
}

/** How a shared link left Kadao (G-01): the phone's share sheet, a copied link, or one of the apps. */
export const SHARE_MEDIUMS = ["share_sheet", "copy_link", ...SHARE_APPS] as const;
export type ShareMedium = (typeof SHARE_MEDIUMS)[number];
export const SHARE_SOURCE = "tourist_share";

/**
 * The link a customer shares from a listing page (G-01, decided 2026-12-14): tagged so a visit counts as a share,
 * with the sharer's code when they are signed in. Never the account id, name or phone.
 */
export function shareLink(origin: string, path: string, medium: ShareMedium, ref?: string | null) {
  const url = new URL(path, origin);
  url.searchParams.set("utm_source", SHARE_SOURCE);
  url.searchParams.set("utm_medium", medium);
  if (ref) url.searchParams.set("ref", ref);
  return url.toString();
}
