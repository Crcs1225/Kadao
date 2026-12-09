import { expect, test } from "@playwright/test";

import { api, signIn } from "../lib/convex";
import { manilaDate, STAFF_PASSWORD } from "../lib/env";

/**
 * Weekly driver pay (P1-16) on staging: the demo driver keeps a payout account and sees what is due,
 * what comes next payday and each trip; the admin's payday list reconciles. The account is saved with
 * the same values each run, so it never starts the 48-hour hold.
 */

const ACCOUNT = { method: "gcash" as const, accountName: "Demo Driver One", accountNumber: "09170000001" };

test.describe("driver weekly pay", () => {
  test("the driver keeps a payout account and sees weekly pay with each trip", async () => {
    const driver = await signIn("driver01");
    await driver.mutation(api.driverSettlements.setMyPayoutAccount, ACCOUNT);
    const pay = (await driver.query(api.driverSettlements.mine, { onDate: manilaDate() }))!;
    expect(pay.account).toEqual({ method: "gcash", accountName: ACCOUNT.accountName, accountNumber: "••••0001" });
    expect(pay.nextPayday).toBeGreaterThan(Date.now());
    // Monday is the payday: the next one is at most a week away.
    expect(pay.nextPayday! - Date.now()).toBeLessThanOrEqual(7 * 24 * 3_600_000);
    for (const line of pay.lines) {
      expect(["due", "next_week", "paid"]).toContain(line.state);
      expect(line.amount).toBeGreaterThan(0);
    }
    const open = pay.lines.filter((l) => l.state !== "paid");
    if (pay.lines.length < 50) expect(open.reduce((sum, l) => sum + l.amount, 0)).toBe(pay.due + pay.upcoming);
  });

  test("the admin's payday list reconciles and shows where to send the pay", async () => {
    test.skip(!STAFF_PASSWORD, "Set KADAO_E2E_STAFF_PASSWORD to sign in as admin.");
    const admin = await signIn("admin");
    const day = await admin.query(api.driverSettlements.payday, { onDate: manilaDate() });
    expect(day.totals.earned).toBe(day.totals.due + day.totals.upcoming + day.totals.settled);
    const row = day.drivers.find((r) => r.account?.accountNumber === ACCOUNT.accountNumber);
    if (row) expect(row.account).toMatchObject(ACCOUNT);
  });
});
