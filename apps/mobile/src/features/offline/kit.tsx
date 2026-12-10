import { api } from '@kadao/backend/api';
import { useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useEffect, useState } from 'react';

import { keep, readKept } from '@/lib/kept';

type Mine = NonNullable<FunctionReturnType<typeof api.tripSync.mine>>;
export type KeptTrip = Mine['trips'][number];
export type Contact = NonNullable<NonNullable<FunctionReturnType<typeof api.me.details>>['emergencyContact']>;
/** What this person needs when the app opens without signal: who they are, their rides, and whom to text in an emergency. */
export type Kit = { owner: string; role: Mine['role']; trips: KeptTrip[]; contact: Contact | null };

/** Keeps the kit up to date while there is signal. Mounted once. */
export function KitKeeper() {
  const mine = useQuery(api.tripSync.mine, {});
  const details = useQuery(api.me.details, {});
  const kit: Kit | null = mine && details ? { ...mine, contact: details.emergencyContact } : null;
  const text = kit ? JSON.stringify(kit) : null;
  useEffect(() => {
    if (text) void keep('kit', JSON.parse(text)).catch(() => undefined);
  }, [text]);
  return null;
}

/** On signing out: the rides and contacts on this phone belong to that person. */
export const forgetKit = () => keep('kit', null).catch(() => undefined);

export function useKit(): Kit | null {
  const [kit, setKit] = useState<Kit | null>(null);
  useEffect(() => { void readKept<Kit>('kit').then(setKit); }, []);
  return kit;
}
