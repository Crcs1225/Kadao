"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState } from "react";

import { card, ErrorNote, input } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";
import { manilaToday } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";

const BIRTHDAY_PROBLEMS: Record<string, string> = {
  invalid_birthday: "Enter a real birthday.",
  underage: "Kadao accounts are for people 18 and older.",
};

/**
 * New email accounts finish a one-step setup (birthday, for the age check) before using Kadao.
 * The phone app has the same step with travel interests; on the web the birthday is enough.
 */
export function OnboardingGate({ birthdaySaved }: { birthdaySaved: boolean }) {
  const saveBirthday = useMutation(api.me.saveOnboardingBirthday);
  const complete = useMutation(api.me.completeOnboarding);
  const [birthday, setBirthday] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      if (!birthdaySaved) {
        const problem = await saveBirthday({ birthday });
        if (problem) {
          setError(BIRTHDAY_PROBLEMS[problem] ?? "Check your birthday and try again.");
          return;
        }
      }
      await complete({});
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className={`${card} mx-auto max-w-md space-y-4`}>
      <h1 className="text-2xl font-extrabold text-ink">Finish setting up your account</h1>
      {birthdaySaved ? (
        <p className="text-muted">Your birthday is saved. Continue to start using Kadao.</p>
      ) : (
        <label className="block space-y-1">
          <span className="text-sm font-semibold text-ink">Birthday</span>
          <DatePicker required yearPicker aria-label="Birthday" className={input} value={birthday} max={manilaToday()} onChange={(day) => setBirthday(day)} />
          <span className="block text-xs text-muted">Used only to confirm you are 18 or older.</span>
        </label>
      )}
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="submit" size="lg" disabled={pending || (!birthdaySaved && !birthday)}>
        {pending ? "Saving…" : "Continue"}
      </Button>
    </form>
  );
}
