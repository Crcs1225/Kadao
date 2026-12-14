"use client";

import { PARTNER_FORMS, type PartnerKind } from "@kadao/core";
import { useId } from "react";

import { manilaToday } from "@/lib/format";
import { Textarea } from "@/components/ui/textarea";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";

/** The questions of one kind of partner (packages/core partners.ts), with what is wrong under each. */
export function PartnerFields({ kind, values, problems, onChange }: { kind: PartnerKind; values: Record<string, string>; problems: Record<string, string>; onChange: (key: string, value: string) => void }) {
  const id = useId();
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {PARTNER_FORMS[kind].fields.map((f) => {
        const common = {
          id: `${id}-${f.key}`, value: values[f.key] ?? "", "aria-invalid": f.key in problems, "aria-describedby": f.key in problems ? `${id}-${f.key}-problem` : undefined,
          onChange: (e: { target: { value: string } }) => onChange(f.key, e.target.value),
        };
        return (
          <div key={f.key} className={f.type === "long" ? "sm:col-span-2" : undefined}>
            <label htmlFor={common.id} className="mb-1 block text-sm font-semibold text-ink">{f.label}{f.optional ? <span className="font-normal text-muted"> (optional)</span> : null}</label>
            {f.type === "long" ? <Textarea {...common} className={`min-h-11 rounded-2xl px-4 h-28 py-3`} maxLength={f.max} placeholder={f.hint} />
              : f.type === "choice" ? (
                <Select value={common.value} onValueChange={(v) => onChange(f.key, v)}>
                  <SelectTrigger id={common.id} aria-invalid={common["aria-invalid"]} aria-describedby={common["aria-describedby"]} className="min-h-11 rounded-2xl px-4"><SelectValue placeholder="Choose" /></SelectTrigger>
                  <SelectContent>{f.choices!.map((c) => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}</SelectContent>
                </Select>
              ) : f.type === "date" ? (
                <DatePicker id={common.id} invalid={common["aria-invalid"]} aria-describedby={common["aria-describedby"]} className="min-h-11 rounded-2xl px-4" min={manilaToday()} value={common.value} onChange={(day) => onChange(f.key, day)} />
              ) : (
                <Input {...common} className="min-h-11 rounded-2xl px-4" placeholder={f.hint} type={f.type === "number" ? "number" : "text"}
                  {...(f.type === "number" ? { min: f.min, max: f.max } : f.type === "pesos" ? { inputMode: "decimal" as const, maxLength: 10 } : { maxLength: f.max })} />
              )}
            {f.key in problems ? <p id={`${id}-${f.key}-problem`} className="mt-1 text-xs text-danger">{problems[f.key]}</p> : null}
          </div>
        );
      })}
    </div>
  );
}

/** A number question starts with a usual answer. */
export const startValues = (kind: PartnerKind): Record<string, string> => Object.fromEntries(PARTNER_FORMS[kind].fields.filter((f) => f.type === "number").map((f) => [f.key, "4"]));
