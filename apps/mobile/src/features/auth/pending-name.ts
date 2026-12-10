import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * The first name typed at sign-up, kept on this phone until the email link is opened.
 * The link only works on the phone that started sign-up, so the name is always here then.
 */
const KEY = 'kadao.pendingName';

export async function savePendingName(name: string) {
  if (Platform.OS === 'web') return;
  try {
    await SecureStore.setItemAsync(KEY, name.trim());
  } catch {
    // Not fatal: the profile is created as "Guest" and the name can be changed later.
  }
}

async function readPendingName(): Promise<string | undefined> {
  if (Platform.OS === 'web') return undefined;
  try {
    return (await SecureStore.getItemAsync(KEY)) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Link (or create) the caller's profile, passing the sign-up name once, then forget it. */
export async function linkProfile(ensureProfile: (args: { name?: string }) => Promise<unknown>, clerkName?: string) {
  const name = await readPendingName();
  await ensureProfile(clerkName || name ? { name: clerkName || name } : {});
  if (name && Platform.OS !== 'web') await SecureStore.deleteItemAsync(KEY).catch(() => undefined);
}
