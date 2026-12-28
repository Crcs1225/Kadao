import { BlogAds } from "@/features/blog/blog-ads";
import { AdsSettings } from "@/features/site/ads-settings";

/** The only part of Kadao that may show ads. */
export default function BlogLayout({ children }: LayoutProps<"/blog">) {
  return <>{children}<BlogAds /><AdsSettings banner /></>;
}
