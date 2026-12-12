import { useRef, useState } from 'react';

import { errorMessage } from '@/lib/format';

export function useOwnerAction() {
  const pending = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(label: string, action: () => Promise<unknown>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      pending.current = false;
      setBusy(null);
    }
  }

  return { busy, error, run };
}
