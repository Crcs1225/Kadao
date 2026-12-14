"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type Category = "restaurant" | "hotel" | "resort" | "transient" | "landmark";

export function RideCatalogForm() {
  const add = useMutation(api.admin.addRideCatalogPlace);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  return (
    <Collapsible className="mb-5 rounded-card border border-line p-4">
      <CollapsibleTrigger className="block w-full text-left cursor-pointer font-bold text-ink">Add a ride place</CollapsibleTrigger>
      <CollapsibleContent><form className="mt-4 space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const lat = String(data.get("lat") ?? "").trim();
        const lng = String(data.get("lng") ?? "").trim();
        setError("");
        setSaved(false);
        if (Boolean(lat) !== Boolean(lng)) {
          setError("Enter both coordinates to place a map pin.");
          return;
        }
        setPending(true);
        void add({
          name: String(data.get("name") ?? ""),
          category: data.get("category") as Category,
          location: lat && lng ? { lat: Number(lat), lng: Number(lng) } : undefined,
        }).then(() => { form.reset(); setSaved(true); }).catch((failure) => setError(errorText(failure))).finally(() => setPending(false));
      }}>
        <fieldset disabled={pending} className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">Place name<Input name="name" maxLength={120} required /></label>
          <label className="grid gap-1 text-sm font-semibold">
            Category
            <Select name="category" defaultValue="restaurant"><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="restaurant">Restaurant</SelectItem><SelectItem value="hotel">Hotel</SelectItem>
              <SelectItem value="resort">Resort</SelectItem><SelectItem value="transient">Transient stay</SelectItem><SelectItem value="landmark">Landmark</SelectItem>
            </SelectContent></Select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Latitude (optional)<Input name="lat" type="number" step="any" min="-90" max="90" /></label>
          <label className="grid gap-1 text-sm font-semibold">Longitude (optional)<Input name="lng" type="number" step="any" min="-180" max="180" /></label>
        </fieldset>
        <Button type="submit" disabled={pending}>{pending ? "Saving..." : "Save place"}</Button>
        {saved && <p role="status" className="text-sm text-success">Place saved. You can now add a fare for it in a fare draft.</p>}
        {error && <Alert>{error}</Alert>}
      </form></CollapsibleContent>
    </Collapsible>
  );
}
