
import { useMutation } from 'convex/react';
import type { FunctionArgs, FunctionReference, FunctionReturnType } from 'convex/server';
import { useCallback, useRef } from 'react';

type KeyedRef = FunctionReference<'mutation', 'public', { idempotencyKey?: string }>;

function newKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
}

/**
 * A mutation that sends an idempotency key (packages/backend/convex/lib/idempotency.ts). Repeating the same call,
 * a double tap or a retry after a lost response, reuses the key, so the server applies it once and
 * returns the first result. Once a call succeeds, the same arguments get a new key: a deliberate
 * second order is a new action. A demo 'failed' payment also gets a new key for the next try.
 */
export function useKeyedMutation<F extends KeyedRef>(ref: F) {
  const mutate = useMutation(ref);
  const keys = useRef(new Map<string, string>());
  return useCallback(async (args: Omit<FunctionArgs<F>, 'idempotencyKey'>): Promise<FunctionReturnType<F>> => {
    const fingerprint = JSON.stringify(args);
    const key = keys.current.get(fingerprint) ?? newKey();
    keys.current.set(fingerprint, key);
    const call = mutate as unknown as (a: FunctionArgs<F>) => Promise<FunctionReturnType<F>>;
    const result = await call({ ...args, idempotencyKey: key } as FunctionArgs<F>);
    keys.current.delete(fingerprint);
    return result;
  }, [mutate]);
}
