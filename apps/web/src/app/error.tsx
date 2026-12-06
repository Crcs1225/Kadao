"use client";

import { useEffect } from "react";

import { ErrorScreen } from "@/components/ui/error-screen";
import { errorText } from "@/lib/errors";

/** Any page that fails to load shows this instead of the framework's default screen. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <ErrorScreen
      title="This page could not load"
      action={<button type="button" onClick={reset} className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-bold text-white">Try again</button>}
    >
      {errorText(error)}
    </ErrorScreen>
  );
}
