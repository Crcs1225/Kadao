import { api } from "@kadao/backend/api";
import { ConvexHttpClient } from "convex/browser";

import { CONVEX_URL, passwordFor } from "./env";

export { api };

/** Seconds until a JWT expires (its `exp` claim). */
function secondsLeft(token: string) {
  const payload = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8")) as { exp?: number };
  return (payload.exp ?? 0) - Date.now() / 1000;
}

/**
 * The bot check before a sign-in. Nothing to do while it is off. With Cloudflare's test keys (the only keys a test
 * server may use) the dummy answer passes.
 */
export async function passBotCheck(client: ConvexHttpClient, username: string) {
  const { siteKey } = await client.query(api.botCheck.config, {});
  if (siteKey) await client.action(api.botCheck.verify, { purpose: "sign_in", who: username, token: "XXXX.DUMMY.TOKEN.XXXX" });
}

/** Signs in with the password. The tests share the demo accounts, so when the sign-in limit asks to wait, wait and try again. */
export async function passwordSignIn(client: ConvexHttpClient, username: string) {
  for (let attempt = 1; ; attempt++) {
    await passBotCheck(client, username);
    const result = await client.mutation(api.auth.signInWithUsernamePassword, { username, password: passwordFor(username) });
    if (result.status === "complete" || attempt === 3) return result;
    const { userError } = result;
    if (userError.error !== "RATE_LIMITED") return result;
    await new Promise((done) => setTimeout(done, Math.min(userError.retryAfterMs, 30_000) + 1_000));
  }
}

/**
 * A Convex client signed in as a demo account. Access tokens are short-lived, so it signs in again
 * shortly before the token expires (journeys can wait minutes for a driver).
 */
export class Client {
  private client = new ConvexHttpClient(CONVEX_URL);
  private token = "";
  constructor(private readonly username: string) {}

  async signIn() {
    // An expired token on the request would make the sign-in itself fail.
    this.client.clearAuth();
    const result = await passwordSignIn(this.client, this.username);
    if (result.status !== "complete") throw new Error(`Sign-in as ${this.username} failed: ${JSON.stringify(result.userError)}`);
    this.token = result.tokens.accessToken;
    this.client.setAuth(this.token);
  }

  private async fresh() {
    if (!this.token || secondsLeft(this.token) < 20) await this.signIn();
    return this.client;
  }

  query: ConvexHttpClient["query"] = async (...args) => (await this.fresh()).query(...args);
  mutation: ConvexHttpClient["mutation"] = async (...args) => (await this.fresh()).mutation(...args);
  action: ConvexHttpClient["action"] = async (...args) => (await this.fresh()).action(...args);
}

const cache = new Map<string, Promise<Client>>();

/** A client signed in as a demo account (one per account per test worker). */
export function signIn(username: string): Promise<Client> {
  let client = cache.get(username);
  if (!client) {
    client = (async () => {
      const c = new Client(username);
      await c.signIn();
      await c.mutation(api.me.ensureProfile, {});
      return c;
    })();
    cache.set(username, client);
    client.catch(() => cache.delete(username));
  }
  return client;
}

/** A client with no account (what a visitor's browser can call). */
export const anonymous = () => new ConvexHttpClient(CONVEX_URL);

/** The ConvexError code of a failed call, or undefined. */
export function errorCode(error: unknown): string | undefined {
  const data = (error as { data?: unknown })?.data;
  return data && typeof data === "object" && "code" in data ? String((data as { code: unknown }).code) : undefined;
}

/** Poll `read` until it returns a truthy value (staging is shared, so other activity can delay things). */
export async function waitFor<T>(read: () => Promise<T | null | undefined | false>, what: string, timeoutMs = 90_000, everyMs = 2_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value) return value;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, everyMs));
  }
}

/** A key the server accepts for idempotent mutations. */
export const retryKey = (label: string) => `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`.slice(0, 64);
