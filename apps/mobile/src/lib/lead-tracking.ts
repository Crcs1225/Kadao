import { api } from '@kadao/backend/api';
import type { ContactChannel, LeadListingKind } from '@kadao/core';
import { useMutation } from 'convex/react';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';

import { useTenant } from '@/lib/session';
import { manilaToday } from '@/lib/time';

/**
 * Free-listing leads (decided 2026-12-13): a resort or restaurant opened in the app, or one of its
 * contact links tapped, is counted with an anonymous random id kept on this phone (never the account).
 */

const KEY = 'kadao.visitor';
let cached: Promise<string | null> | null = null;
const seen = new Set<string>();

const store = Platform.OS === 'web'
  ? { get: async (k: string) => globalThis.localStorage?.getItem(k) ?? null, set: async (k: string, v: string) => { globalThis.localStorage?.setItem(k, v); } }
  : { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync };

function visitorId() {
  cached ??= (async () => {
    try {
      const saved = await store.get(KEY);
      if (saved && /^[a-z0-9]{16,40}$/.test(saved)) return saved;
      const id = Array.from({ length: 24 }, () => '0123456789abcdefghijklmnopqrstuvwxyz'[Math.floor(Math.random() * 36)]).join('');
      await store.set(KEY, id);
      return id;
    } catch {
      return null;
    }
  })();
  return cached;
}

type Lead = { kind: LeadListingKind; listingId: string; event: 'view' } | { kind: LeadListingKind; listingId: string; event: 'contact'; channel: ContactChannel };

/** Send one lead. Never throws and never waits: counting must not get in the tourist's way. */
export function useTrackLead() {
  const track = useMutation(api.listingLeads.track);
  const { tenantSlug } = useTenant();
  return useCallback((lead: Lead) => {
    void visitorId().then((visitor) => (visitor ? track({ tenantSlug, visitor, via: 'app', ...lead }) : null)).catch(() => {});
  }, [track, tenantSlug]);
}

/** Count a listing opened in the app once a day per listing (the server also counts each visitor once a day). */
export function useListingView(kind: LeadListingKind, listingId: string) {
  const track = useTrackLead();
  useEffect(() => {
    const key = `${listingId}:${manilaToday()}`;
    if (seen.has(key)) return;
    seen.add(key);
    track({ kind, listingId, event: 'view' });
  }, [kind, listingId, track]);
}
