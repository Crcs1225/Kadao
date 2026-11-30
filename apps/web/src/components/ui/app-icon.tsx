import Image from "next/image";

/** The Kadao app icon (lighthouse "K"), the same as the mobile app's. Decorative next to the name. */
export function AppIcon({ size = 40, className = "" }: { size?: number; className?: string }) {
  return <Image src="/kadao-icon.png" alt="" width={size} height={size} className={`shrink-0 rounded-[22%] ${className}`} priority />;
}
