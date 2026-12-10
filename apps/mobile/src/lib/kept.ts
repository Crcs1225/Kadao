import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Small things kept on this phone between starts, encrypted (names, numbers, trip codes). The phone's secure store
 * takes short texts only, so a long one is cut into parts. Two sets of parts take turns: a write that is cut off
 * (battery, crash) leaves the last good one.
 */
const PART = 600;
const PREFIX = 'kadao.kept.';

const store = Platform.OS === 'web'
  ? {
      get: async (k: string) => globalThis.localStorage?.getItem(k) ?? null,
      set: async (k: string, v: string) => { globalThis.localStorage?.setItem(k, v); },
      remove: async (k: string) => { globalThis.localStorage?.removeItem(k); },
    }
  : { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, remove: SecureStore.deleteItemAsync };

type Index = { set: 0 | 1; parts: number };

async function readIndex(name: string): Promise<Index | null> {
  const raw = await store.get(PREFIX + name);
  return raw ? (JSON.parse(raw) as Index) : null;
}

export async function readKept<T>(name: string): Promise<T | null> {
  try {
    const index = await readIndex(name);
    if (!index) return null;
    const parts = await Promise.all(Array.from({ length: index.parts }, (_, i) => store.get(`${PREFIX}${name}.${index.set}.${i}`)));
    return JSON.parse(parts.join('')) as T;
  } catch {
    return null;
  }
}

async function write(name: string, value: unknown) {
  const old = await readIndex(name).catch(() => null);
  if (value === null) {
    await store.remove(PREFIX + name);
  } else {
    const text = JSON.stringify(value);
    const set = old?.set === 0 ? 1 : 0;
    const parts = Math.ceil(text.length / PART);
    for (let i = 0; i < parts; i++) await store.set(`${PREFIX}${name}.${set}.${i}`, text.slice(i * PART, (i + 1) * PART));
    await store.set(PREFIX + name, JSON.stringify({ set, parts } satisfies Index));
  }
  for (let i = 0; old && i < old.parts; i++) await store.remove(`${PREFIX}${name}.${old.set}.${i}`);
}

let last: Promise<unknown> = Promise.resolve();

/** Save (null: forget). Writes follow each other in order. */
export function keep(name: string, value: unknown): Promise<void> {
  const next = last.then(() => write(name, value));
  last = next.catch(() => undefined);
  return next;
}
