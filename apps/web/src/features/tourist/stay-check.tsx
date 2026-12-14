"use client";

import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/errors";

/** G-10 "Did you stay?": Yes or No on the notice, once. */
export function StayCheck({ inquiryId }: { inquiryId: Id<"listingInquiries"> }) {
  const q = useQuery(api.listingInquiries.stayQuestion, { inquiryId });
  const answer = useMutation(api.listingInquiries.answerStay);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  if (!q) return null;
  if (q.answer) return <p className="mt-2 text-sm font-semibold text-success">Thanks! You answered {q.answer === "stayed" ? "Yes" : "No"}.</p>;
  async function send(stayed: boolean) {
    setPending(true);
    setError("");
    try {
      await answer({ inquiryId, stayed });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" disabled={pending} onClick={() => void send(true)}>Yes, I {q.kind === "resort" ? "stayed" : "ate there"}</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void send(false)}>No</Button>
      {error ? <p role="alert" className="w-full text-sm text-danger">{error}</p> : null}
    </div>
  );
}
