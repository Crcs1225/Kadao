// Live check: an unanswered offer expires after the real 30 s window (Convex scheduler).
import { ConvexHttpClient } from "convex/browser";
import { anyApi as api } from "convex/server";
const url = process.env.CONVEX_URL ?? "http://127.0.0.1:3210";
const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
async function signIn(username) {
  const c = new ConvexHttpClient(url);
  const r = await c.mutation(api.auth.signInWithUsernamePassword, { username, password: "Bolinao-Demo-2026" });
  c.setAuth(r.tokens.accessToken);
  return c;
}
const tourist = await signIn("tourist");
const d = await signIn("driver03");
try { await d.mutation(api.dispatch.checkInWithCode, { terminalCode: "BLN-T1" }); } catch (e) { console.log("check-in:", e.data?.code ?? e.message); }
const id = await tourist.mutation(api.bookings.createRide, { destinationSlug: "lighthouse", pickup: "Terminal", pickupAt: null });
await tourist.mutation(api.bookings.payBookingFee, { bookingId: id, method: "gcash" });
const board = async () => (await (await signIn("dispatcher")).query(api.dispatch.board, { onDate: today })).rideLine.map((r) => `${r.name}:${r.offer ? r.offer.destinationName + "@" + r.offer.offerId.slice(-5) : "-"}:skips${r.skipsLeft}`);
console.log("t=0  ", await board());
await new Promise((r) => setTimeout(r, 32_000));
console.log("t=32s", await board());
await tourist.mutation(api.bookings.cancel, { bookingId: id }).catch(() => {});
await d.mutation(api.dispatch.checkOut, {}).catch(() => {});
