import { NavigationLink as Link } from "@/components/ui/navigation-link";
import { AppIcon } from "@/components/ui/app-icon";

/** Public site navigation, shared by the header (client) and the footer (server). */
export const SITE_NAV = [
  { href: "/discover", label: "Discover" },
  { href: "/resorts", label: "Resorts" },
  { href: "/restaurants", label: "Restaurants" },
  { href: "/guides", label: "Guides" },
  { href: "/blog", label: "Blog" },
  { href: "/about", label: "About" },
] as const;

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="Kadao home">
      <AppIcon size={40} />
      <span className="text-2xl font-extrabold tracking-tighter text-primary">Kadao</span>
    </Link>
  );
}
