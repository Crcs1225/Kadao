import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** One thing the tourist wants to do on this trip. Kept on this phone only (there is no server copy yet). */
export type PlanItem = { id: string; title: string; done: boolean; at: number };

const KEY = 'kadao.tripPlan.v1';
/**
 * SecureStore values should stay near 2 KB. An item is about 150 bytes of JSON, so the plan keeps
 * the newest 12 items (titles are also capped below).
 */
const MAX = 12;
const MAX_TITLE = 80;

async function read(): Promise<PlanItem[]> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : await SecureStore.getItemAsync(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as PlanItem[]).filter((i) => typeof i?.title === 'string') : [];
  } catch {
    return [];
  }
}

async function write(items: PlanItem[]) {
  const raw = JSON.stringify(items);
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, raw);
    else await SecureStore.setItemAsync(KEY, raw);
  } catch {
    // Storage unavailable (private browsing): the plan lives for this session only.
  }
}

// One copy in memory so every screen using the plan sees the same items. It loads once; changes wait for
// that load, so adding an item while the saved plan is still being read never overwrites it.
let cache: PlanItem[] | null = null;
let loading: Promise<PlanItem[]> | null = null;
const listeners = new Set<(items: PlanItem[]) => void>();

function load(): Promise<PlanItem[]> {
  loading ??= read().then((saved) => {
    cache = saved.slice(0, MAX);
    listeners.forEach((l) => l(cache!));
    return cache;
  });
  return loading;
}

function change(update: (items: PlanItem[]) => PlanItem[]) {
  void load().then(() => {
    // The newest MAX items, the same as what is saved, so nothing disappears after a restart.
    cache = update(cache ?? []).slice(0, MAX);
    listeners.forEach((l) => l(cache!));
    void write(cache);
  });
}

/** The trip plan: items plus add / toggle / remove. `ready` is false until the saved plan has loaded. */
export function useTripPlan() {
  const [items, setItems] = useState<PlanItem[] | null>(cache);
  useEffect(() => {
    listeners.add(setItems);
    void load().then(setItems);
    return () => {
      listeners.delete(setItems);
    };
  }, []);

  const add = useCallback((title: string) => {
    const t = title.trim().slice(0, MAX_TITLE);
    if (!t) return;
    change((list) => [{ id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`, title: t, done: false, at: Date.now() }, ...list]);
  }, []);
  const toggle = useCallback((id: string) => change((list) => list.map((i) => (i.id === id ? { ...i, done: !i.done } : i))), []);
  const remove = useCallback((id: string) => change((list) => list.filter((i) => i.id !== id)), []);
  return { items: items ?? [], ready: items !== null, add, toggle, remove };
}
