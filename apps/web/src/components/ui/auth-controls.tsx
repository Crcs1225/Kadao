"use client";

import { OTPInput, REGEXP_ONLY_DIGITS } from "input-otp";
import { Eye, EyeOff } from "lucide-react";
import { useId, useState, type ComponentProps } from "react";
import { cn } from "@/lib/cn";

export function AuthButton({ className, ...props }: ComponentProps<"button">) {
  return <button data-slot="button" className={cn("min-h-12 rounded-input bg-primary px-5 py-3 font-bold text-ink shadow-cta hover:bg-primary/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50", className)} {...props} />;
}

export function AuthField({ label, className, type = "text", ...props }: ComponentProps<"input"> & { label: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div data-slot="field" className="grid min-w-0 gap-2">
      <label htmlFor={id} className="text-sm font-bold">{label}</label>
      <div className="relative">
        <input data-slot="input" {...props} id={id} type={visible ? "text" : type} className={cn("h-12 w-full rounded-input border border-slate-300 bg-white px-4 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/35 aria-invalid:border-danger", type === "password" && "pr-12", className)} />
        {type === "password" && (
          <button type="button" aria-label={visible ? "Hide password" : "Show password"} aria-controls={id} className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-input text-muted hover:text-ink" onClick={() => setVisible(!visible)}>
            {visible ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        )}
      </div>
    </div>
  );
}

export function AuthCodeInput({ value, onChange, disabled }: { value: string; onChange: (value: string) => void; disabled: boolean }) {
  const id = useId();
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-bold">Verification code</label>
      <OTPInput id={id} data-slot="input-otp" value={value} onChange={onChange} disabled={disabled} pattern={REGEXP_ONLY_DIGITS} maxLength={6} autoComplete="one-time-code" containerClassName="w-full"
        render={({ slots }) => (
          <div aria-hidden="true" className="grid grid-cols-6 gap-2">
            {slots.map(({ char, isActive }, index) => (
              <div key={index} data-slot="input-otp-slot" data-active={isActive} className="grid min-h-12 place-items-center rounded-input border border-slate-300 bg-white text-lg font-bold data-[active=true]:border-primary data-[active=true]:ring-2 data-[active=true]:ring-primary/35">
                {char ?? <span className="text-faint">–</span>}
              </div>
            ))}
          </div>
        )} />
    </div>
  );
}
