"use client";

import { DetailUnavailable } from "@/components/ui/detail-unavailable";

export default function GuideProfileError() {
  return <DetailUnavailable title="Guide profile unavailable" description="Check the link or choose another guide from the directory." href="/guides#local-guides" linkLabel="See local guides" />;
}
