"use client";

import { api } from "@kadao/backend/api";
import { useMutation, usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Alert, field } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";

import { AdminLoadMore } from "./admin-pagination";

type Request = FunctionReturnType<typeof api.accountRequests.queue>["page"][number];

export function AccountRequestsPanel() {
  const { results, status, loadMore } = usePaginatedQuery(api.accountRequests.queue, {}, { initialNumItems: 10 });
  return (
    <Card as="section" aria-labelledby="account-requests" className="space-y-4 p-5 sm:p-8">
      <div>
        <h2 id="account-requests" className="text-lg font-bold">Account change requests</h2>
        <p className="mt-1 text-sm text-muted">Review requests submitted from the mobile app.</p>
      </div>
      {status === "LoadingFirstPage" ? <p className="text-sm text-muted">Loading requests…</p> : null}
      {status === "Exhausted" && !results.length ? <p className="text-sm text-muted">No requests awaiting review.</p> : null}
      {results.map((request) => <RequestRow key={request._id} request={request} />)}
      <AdminLoadMore status={status} loadMore={loadMore} label="requests" />
    </Card>
  );
}

function RequestRow({ request }: { request: Request }) {
  const resolve = useMutation(api.accountRequests.resolve);
  const [response, setResponse] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await resolve({ requestId: request._id, response });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="space-y-3 rounded-xl border border-line p-4">
      <div>
        <h3 className="break-words font-semibold">{request.topic}</h3>
        <Link href={`/admin/users/${request.profileId}`} className="text-sm font-semibold text-primary hover:underline">{request.name}</Link>
      </div>
      <p className="whitespace-pre-wrap break-words text-sm text-muted">{request.details}</p>
      <form className="space-y-2" onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <label className="block text-sm font-semibold">Reply to {request.name}
          <Textarea className={field} rows={2} maxLength={1000} required value={response} onChange={(event) => setResponse(event.target.value)} />
        </label>
        {error ? <Alert>{error}</Alert> : null}
        <Button disabled={busy || !response.trim()}>{busy ? "Sending…" : "Send reply and resolve"}</Button>
      </form>
    </article>
  );
}
