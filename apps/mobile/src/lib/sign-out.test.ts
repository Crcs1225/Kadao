import { afterEach, expect, test, vi } from 'vitest';
import { SignOutTimeout, waitForSignOut } from './sign-out';

afterEach(() => { vi.useRealTimers(); });

test('a stalled sign-out releases the UI without reporting success', async () => {
  vi.useFakeTimers();
  const result = expect(waitForSignOut(new Promise<void>(() => {}))).rejects.toBeInstanceOf(SignOutTimeout);
  await vi.advanceTimersByTimeAsync(15_000);
  await result;
});

test('sign-out preserves success and errors and clears the timer', async () => {
  vi.useFakeTimers();
  await waitForSignOut(Promise.resolve());
  await expect(waitForSignOut(Promise.reject(new Error('offline')))).rejects.toThrow('offline');
  expect(vi.getTimerCount()).toBe(0);
});
