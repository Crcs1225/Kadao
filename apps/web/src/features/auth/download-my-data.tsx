"use client";

import { api } from "@kadao/backend/api";
import { useConvex } from "convex/react";
import { Download } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorNote } from "@/features/tourist/tourist-ui";
import { errorText } from "@/lib/errors";

/** "Download my data": the person's own details and records as a JSON file. */
export function DownloadMyData() {
  const convex = useConvex();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const data = await convex.query(api.me.exportData, {});
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `kadao-my-data-${data.exportedAt.slice(0, 10)}.json`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="my-data-title" className="space-y-3 p-5">
      <h2 id="my-data-title" className="flex items-center gap-2 font-bold text-ink"><Download size={18} className="text-primary" aria-hidden /> Your data</h2>
      <p className="text-sm text-muted">Download your details and records as a file (JSON): bookings, payments, reviews and messages, and your papers, trips and payouts if you work with Kadao.</p>
      {error ? <ErrorNote>{error}</ErrorNote> : null}
      <Button type="button" disabled={busy} onClick={() => void download()} variant="outline" className="font-bold">
        {busy ? "Preparing…" : "Download my data"}
      </Button>
    </Card>
  );
}
