"use client";

import { useEffect } from "react";

import { Button } from "@/components/ui/button";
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
      action={<Button type="button" onClick={reset} className="min-h-11 rounded-full px-5 text-sm">Try again</Button>}
    >
      {errorText(error)}
    </ErrorScreen>
  );
}
