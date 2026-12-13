import { httpRouter } from "convex/server";

import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { resend } from "./lib/emailBudget";
import { verifyPrivateMedia } from "./lib/privateMedia";

const http = httpRouter();

/** Private files behind short-lived signed links (lib/privateMedia.ts). */
http.route({
  path: "/private-media",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    const ok = await verifyPrivateMedia(id, url.searchParams.get("exp") ?? "", url.searchParams.get("sig") ?? "");
    if (!ok) return new Response("Link expired or not valid.", { status: 403, headers: { "Cache-Control": "no-store" } });
    const blob = await ctx.storage.get(id as Id<"_storage">);
    if (!blob) return new Response("Not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
    return new Response(blob, {
      headers: {
        "Content-Type": blob.type || "application/octet-stream",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  }),
});

/** Resend delivery reports (delivered, bounced, complained), checked with RESEND_WEBHOOK_SECRET. */
http.route({
  path: "/resend-webhook",
  method: "POST",
  handler: httpAction(async (ctx, request) => await resend.handleResendEventWebhook(ctx, request)),
});

export default http;
