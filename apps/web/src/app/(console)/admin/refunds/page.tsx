import { Suspense } from "react";

import { AdminPanelPage } from "@/features/admin/admin-panel-page";
import { PromoCredit } from "@/features/admin/promo-credit";
import { RefundsPanel } from "@/features/admin/refunds-panel";

export const metadata = { title: "Refunds | Kadao" };

export default function Page({ searchParams }: PageProps<"/admin/refunds">) {
  return (
    <AdminPanelPage section="Refunds">
      <div className="space-y-6">
        <Suspense fallback={<p role="status">Loading refunds…</p>}><RefundsTab searchParams={searchParams} /></Suspense>
        <PromoCredit />
      </div>
    </AdminPanelPage>
  );
}

/** Links from the dashboard open the list they are about (`/admin/refunds?tab=stays`). */
async function RefundsTab({ searchParams }: Pick<PageProps<"/admin/refunds">, "searchParams">) {
  const { tab } = await searchParams;
  const open = typeof tab === "string" ? tab : undefined;
  return <RefundsPanel key={open ?? ""} open={open} />;
}
