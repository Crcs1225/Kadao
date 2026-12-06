import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { StayDetail } from "@/features/resorts/stay-detail";

export const instant = false;

export default function Page() {
  return <PublicCatalogGate accountTenant service="stays"><StayDetail /></PublicCatalogGate>;
}
