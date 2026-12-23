/** A bundled alert is optional. Never let a missing asset interrupt a timed offer. */
export function offerSoundUri(resolve: () => { uri: string } | null | undefined) {
  try {
    return resolve()?.uri || null;
  } catch {
    return null;
  }
}
