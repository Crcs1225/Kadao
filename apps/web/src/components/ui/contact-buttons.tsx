import { MessageSquare, Phone } from "lucide-react";

/**
 * Call or text the other side of a ride (decided 2026-12-08: real numbers, shown only while the ride
 * is on). Opens the phone's own dialer or messages app, so it works on load-only plans too.
 */
export function ContactButtons({ phone, who }: { phone: string | null; who: string }) {
  if (!phone) return <p className="text-sm text-muted">{who} has no mobile number on file.</p>;
  const tel = phone.replace(/[^\d+]/g, "");
  const link = "inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-line bg-white px-4 text-sm font-bold text-ink hover:border-primary";
  return (
    <div className="flex gap-2">
      <a href={`tel:${tel}`} className={link} aria-label={`Call ${who}`}><Phone size={16} aria-hidden /> Call</a>
      <a href={`sms:${tel}`} className={link} aria-label={`Text ${who}`}><MessageSquare size={16} aria-hidden /> Text</a>
    </div>
  );
}
