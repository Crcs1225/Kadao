import { StayDirectory, type Stay } from "@/features/resorts/stay-directory";

export function ResortsPage({ initial }: { initial: Stay[] | null }) {
  return <StayDirectory publicPage initial={initial} />;
}
