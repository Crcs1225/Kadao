import { Check, TicketPercent } from "lucide-react";

const dateLabel = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

export function StayPromotionVoucher({ name, percent, flatAmount, roomId, from, through, used, choice }: {
  name: string; percent: number; flatAmount?: number; roomId?: string; from: string; through: string; used?: boolean;
  choice?: { active: boolean; disabledReason?: string; onSelect: () => void };
}) {
  const disabledReason = used ? "Already used" : choice?.disabledReason;
  const className = `grid w-full min-w-0 grid-cols-[auto_minmax(0,1fr)] overflow-hidden rounded-2xl border text-left ${choice?.active ? "border-primary bg-primary-soft" : "border-accent bg-cream"}`;
  const content = (
    <>
      <span className="relative flex min-w-20 flex-col items-center justify-center border-r border-dashed border-primary/50 bg-accent/30 px-2 py-4 text-ink sm:min-w-24">
        <span aria-hidden className="absolute -right-2 -top-2 size-4 rounded-full border-b border-accent bg-white" />
        <span aria-hidden className="absolute -bottom-2 -right-2 size-4 rounded-full border-t border-accent bg-white" />
        <strong className="text-2xl font-extrabold sm:text-3xl">{flatAmount !== undefined ? `\u20b1${(flatAmount / 100).toLocaleString("en-PH")}` : `${percent}%`}</strong>
        <span className="text-xs font-bold uppercase tracking-wider">Off</span>
      </span>
      <span className="flex min-w-0 items-center gap-3 p-3 sm:p-4">
        <span className="hidden size-10 shrink-0 place-items-center rounded-xl bg-pink text-ink sm:grid"><TicketPercent size={19} aria-hidden /></span>
        <span className="min-w-0">
          <span className="block break-words font-extrabold text-ink">{name}</span>
          {roomId && <span className="block text-xs text-muted">Selected room type</span>}
          <span className="mt-1 block text-xs text-muted">
            <time dateTime={from}>{dateLabel.format(new Date(from))}</time>
            {" to "}
            <time dateTime={through}>{dateLabel.format(new Date(through))}</time>
          </span>
          {(disabledReason || choice) && <span className={`mt-1 flex items-center gap-1 text-xs font-bold ${disabledReason ? "text-muted" : "text-primary"}`}>
            {choice?.active && <Check size={14} aria-hidden />}
            {disabledReason ?? (choice?.active ? "Selected" : "Select promotion")}
          </span>}
        </span>
      </span>
    </>
  );
  if (!choice) return <div className={className}>{content}</div>;
  return (
    <button type="button" aria-pressed={choice.active} disabled={Boolean(disabledReason)} onClick={choice.onSelect}
      className={`${className} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary enabled:hover:border-primary disabled:cursor-not-allowed disabled:bg-slate-50`}>
      {content}
    </button>
  );
}
