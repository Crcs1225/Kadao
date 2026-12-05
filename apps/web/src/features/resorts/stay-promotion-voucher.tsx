import { TicketPercent } from "lucide-react";

const dateLabel = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

export function StayPromotionVoucher({ name, percent, flatAmount, roomId, from, through }: {
  name: string; percent: number; flatAmount?: number; roomId?: string; from: string; through: string;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-2xl border border-accent bg-cream">
      <div className="relative flex min-w-20 flex-col items-center justify-center border-r border-dashed border-primary/50 bg-accent/30 px-2 py-4 text-ink sm:min-w-24">
        <span aria-hidden className="absolute -right-2 -top-2 size-4 rounded-full border-b border-accent bg-white" />
        <span aria-hidden className="absolute -bottom-2 -right-2 size-4 rounded-full border-t border-accent bg-white" />
        <strong className="text-2xl font-extrabold sm:text-3xl">{flatAmount !== undefined ? `\u20b1${(flatAmount / 100).toLocaleString("en-PH")}` : `${percent}%`}</strong>
        <span className="text-xs font-bold uppercase tracking-wider">Off</span>
      </div>
      <div className="flex min-w-0 items-center gap-3 p-3 sm:p-4">
        <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-pink text-ink sm:grid"><TicketPercent size={19} aria-hidden /></span>
        <div className="min-w-0">
          <h4 className="break-words font-extrabold text-ink">{name}</h4>
          {roomId && <p className="text-xs text-muted">Selected room type</p>}
          <p className="mt-1 text-xs text-muted">
            <time dateTime={from}>{dateLabel.format(new Date(from))}</time>
            {" to "}
            <time dateTime={through}>{dateLabel.format(new Date(through))}</time>
          </p>
        </div>
      </div>
    </div>
  );
}
