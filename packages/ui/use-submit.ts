import { useCallback, useRef, useState } from "react";

/**
 * One way to save something from a form or a button, on the website and in the phone app: no second save while one
 * runs, the error as a sentence, and which action is busy (\`busy\` is its key, e.g. "accept-<id>"). Each app passes how
 * it words an error (\`errorText\` on the web, \`errorMessage\` on the phone).
 */
export function useSubmit(describe: (error: unknown) => string) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  /** Runs \`fn\` unless something is already saving. True when it worked. */
  const run = useCallback(async (key: string, fn: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(key);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(describe(e));
      return false;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }, [describe]);

  return { busy, pending: busy !== null, error, setError, run };
}
