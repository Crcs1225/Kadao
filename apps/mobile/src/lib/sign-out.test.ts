import { afterEach, expect, test, vi } from 'vitest';
import { SignOutTimeout, signOutHere, within } from './sign-out';

afterEach(() => { vi.useRealTimers(); });

test('the phone is signed out while the server does not answer', async () => {
  const steps: string[] = [];
  await signOutHere({
    refreshToken: async () => 'old-session',
    clear: async () => { steps.push('cleared'); },
    revoke: (token) => { steps.push(`revoke ${token}`); return new Promise(() => {}); },
  });
  expect(steps).toEqual(['cleared', 'revoke old-session']);
});

test('a refused revocation does not fail the sign-out, and no session means nothing to revoke', async () => {
  await signOutHere({ refreshToken: () => 'x', clear: async () => {}, revoke: () => Promise.reject(new Error('offline')) });
  const revoke = vi.fn();
  await signOutHere({ refreshToken: () => null, clear: async () => {}, revoke });
  expect(revoke).not.toHaveBeenCalled();
});

test('a step that never answers stops at its limit', async () => {
  vi.useFakeTimers();
  const result = expect(within(new Promise<void>(() => {}), 15_000)).rejects.toBeInstanceOf(SignOutTimeout);
  await vi.advanceTimersByTimeAsync(15_000);
  await result;
});

test('a step keeps its result or error and clears the timer', async () => {
  vi.useFakeTimers();
  expect(await within(Promise.resolve('done'), 1_000)).toBe('done');
  await expect(within(Promise.reject(new Error('refused')), 1_000)).rejects.toThrow('refused');
  expect(vi.getTimerCount()).toBe(0);
});
