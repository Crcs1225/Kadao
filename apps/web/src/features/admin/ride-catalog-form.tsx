"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState } from "react";

import { Alert, btn, field } from "@/components/ui/console-ui";
import { errorText } from "@/lib/errors";

type Category = "restaurant" | "hotel" | "resort" | "transient" | "landmark";

export function RideCatalogForm() {
  const add = useMutation(api.admin.addRideCatalogPlace);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  return (
    <details className="mb-5 rounded-card border border-line p-4">
      <summary className="cursor-pointer font-bold text-ink">Add a ride place</summary>
      <form className="mt-4 space-y-3" onSubmit={(event) => {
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
          <label className="grid gap-1 text-sm font-semibold">Place name<input name="name" className={field} maxLength={120} required /></label>
          <label className="grid gap-1 text-sm font-semibold">
            Category
            <select name="category" className={field}>
              <option value="restaurant">Restaurant</option><option value="hotel">Hotel</option>
              <option value="resort">Resort</option><option value="transient">Transient stay</option><option value="landmark">Landmark</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">Latitude (optional)<input name="lat" className={field} type="number" step="any" min="-90" max="90" /></label>
          <label className="grid gap-1 text-sm font-semibold">Longitude (optional)<input name="lng" className={field} type="number" step="any" min="-180" max="180" /></label>
        </fieldset>
        <button type="submit" className={btn.primary} disabled={pending}>{pending ? "Saving..." : "Save place"}</button>
        {saved && <p role="status" className="text-sm text-success">Place saved. You can now add a fare for it in a fare draft.</p>}
        {error && <Alert>{error}</Alert>}
      </form>
    </details>
  );
}
