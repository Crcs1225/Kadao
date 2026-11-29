import { MapPin } from "lucide-react";
import Link from "next/link";

/** Public site navigation, shared by the header (client) and the footer (server). */
export const SITE_NAV = [
  { href: "/discover", label: "Discover" },
  { href: "/resorts", label: "Resorts" },
  { href: "/restaurants", label: "Restaurants" },
  { href: "/guides", label: "Guides" },
  { href: "/about", label: "About" },
] as const;

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="Kadao home">
      <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-white">
        <MapPin size={22} aria-hidden />
      </span>
      <span className="text-2xl font-extrabold tracking-tighter text-primary">Kadao</span>
    </Link>
  );
}
