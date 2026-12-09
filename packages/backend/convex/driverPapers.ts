import { PAPER_LABEL, PAPERS_REMINDER_DAYS, papersStatus } from "@kadao/core";
import { v } from "convex/values";

import { internalMutation } from "./_generated/server";
import { audit } from "./lib/audit";
import { takeDriverOffDuty } from "./lib/dispatch";
import { addNotification } from "./lib/notifications";
import { notifyActiveRoles } from "./lib/notify";
import { localDate } from "./lib/time";

/**
 * R-07 daily job (crons.ts): remind drivers and admins 30, 7 and 1 day before a license or OR/CR
 * expires, and on the first day it has expired take the driver offline and tell them. Each reminder
 * goes out once ("<days>:<date>" in papersReminder); recording renewed papers clears it.
 */
export const remind = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const today = localDate(Date.now());
    let sent = 0;
    for await (const driver of ctx.db.query("drivers")) {
      if (driver.status !== "approved" || !driver.papers) continue;
      const { state, first } = papersStatus(driver.papers, today);
      if (!first) continue;
      const step = state === "expired" ? "expired" : PAPERS_REMINDER_DAYS.find((d) => first.daysLeft === d);
      if (step === undefined) continue;
      const key = `${step}:${first.expiresOn}`;
      if (driver.papersReminder === key) continue;
      const paper = PAPER_LABEL[first.paper];
      const profile = await ctx.db.get("profiles", driver.profileId);
      const name = profile?.name ?? "A driver";
      if (step === "expired") {
        await takeDriverOffDuty(ctx, driver);
        await addNotification(ctx, {
          tenantId: driver.tenantId, profileId: driver.profileId, type: "system", title: "Your papers expired",
          body: `Your ${paper} expired on ${first.expiresOn}. You won't get offers until you show the renewed ${paper} to Kadao.`, bookingId: null, read: false,
        });
        await notifyActiveRoles(ctx, driver.tenantId, ["admin", "super_admin"], "Driver papers expired", `${name} (${driver.plate}): ${paper} expired on ${first.expiresOn}. They get no offers until you record the renewed papers in Driver Queue.`);
        await audit(ctx, { tenantId: driver.tenantId, actorId: driver.profileId, action: "driver.papers_expired", entity: "drivers", entityId: driver._id, detail: `${first.paper} ${first.expiresOn}` });
      } else {
        const when = step === 1 ? "tomorrow" : `in ${step} days`;
        await addNotification(ctx, {
          tenantId: driver.tenantId, profileId: driver.profileId, type: "system", title: "Renew your papers",
          body: `Your ${paper} expires ${when} (${first.expiresOn}). Renew it and show it to Kadao so you keep getting offers.`, bookingId: null, read: false,
        });
        if (step !== 30) await notifyActiveRoles(ctx, driver.tenantId, ["admin", "super_admin"], "Driver papers expiring", `${name} (${driver.plate}): ${paper} expires ${when} (${first.expiresOn}).`);
      }
      await ctx.db.patch("drivers", driver._id, { papersReminder: key });
      sent++;
    }
    return sent;
  },
});
