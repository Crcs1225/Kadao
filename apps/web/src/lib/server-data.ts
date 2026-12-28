import "server-only";

/** Null when the backend cannot be reached: the page says so, or loads it in the browser, instead of failing. */
export async function safely<T>(load: () => Promise<T>, what: string): Promise<T | null> {
  if (!process.env.NEXT_PUBLIC_CONVEX_URL) return null;
  try {
    return await load();
  } catch (error) {
    console.error(`${what} unavailable`, error);
    return null;
  }
}
