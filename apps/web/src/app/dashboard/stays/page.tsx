import { PublicCatalogGate } from "@/features/site/public-catalog-gate";
import { StayDirectory } from "@/features/resorts/stay-directory";

export const instant = false;

export default function Page() {
  return <PublicCatalogGate accountTenant service="stays"><StayDirectory /></PublicCatalogGate>;
}
