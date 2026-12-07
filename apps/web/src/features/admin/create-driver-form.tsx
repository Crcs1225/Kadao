"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";

import { Alert, btn, field } from "@/components/ui/console-ui";

import { AdminDialog } from "./admin-dialog";
import { useAction } from "./use-action";

export function CreateDriverForm() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={btn.primary} onClick={() => setOpen(true)}>Add driver account</button>
      {open ? <DriverAccountDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DriverAccountDialog({ onClose }: { onClose: () => void }) {
  const create = useMutation(api.admin.createDriverAccount);
  const { error, pending, run } = useAction();
  const [created, setCreated] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const username = String(values.get("username")).trim().toLowerCase();
    setCreated(null);
    if (await run(() => create({
      username,
      name: String(values.get("name")),
      password: String(values.get("password")),
      licenseNo: String(values.get("licenseNo")),
      registrationNo: String(values.get("registrationNo")),
      plate: String(values.get("plate")),
      vehicle: "tricycle",
      seats: Number(values.get("seats") ?? 4),
      hasSmartphone: values.has("hasSmartphone"),
    }))) {
      form.reset();
      setCreated(username);
    }
  }

  return (
    <AdminDialog title="Add driver account" pending={pending} onClose={onClose}>
      <form className="space-y-4" onSubmit={(event) => void submit(event)} autoComplete="off">
        <p className="text-sm text-muted">Share the sign-in details privately and ask the driver to change their starter password. The driver starts in Pending verification.</p>
        <fieldset disabled={pending} className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-semibold">
            Full name
            <input name="name" className={field} maxLength={80} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Username
            <input name="username" className={field} pattern="[A-Za-z0-9_]{3,32}" required />
            <span className="text-xs font-normal text-muted">3–32 letters, numbers, or underscores.</span>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Driver&apos;s license number
            <input name="licenseNo" className={field} maxLength={20} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            OR/CR number
            <input name="registrationNo" className={field} maxLength={30} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Plate number
            <input name="plate" className={field} maxLength={20} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Vehicle
            <select name="vehicle" className={field}>
              <option value="tricycle">Tricycle</option>
              <option value="motorbike" disabled>Motorcycle (coming soon)</option>
              <option value="car" disabled>Car (coming soon)</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Passenger seats
            <input name="seats" type="number" min={1} max={20} defaultValue={4} className={field} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Starter password
            <input name="password" type="password" autoComplete="new-password" className={field} minLength={12} maxLength={72} required />
            <span className="text-xs font-normal text-muted">12–72 characters.</span>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input name="hasSmartphone" type="checkbox" defaultChecked />
            Driver has a smartphone
          </label>
        </fieldset>
        {error ? <Alert>{error}</Alert> : null}
        {created ? <p role="status" className="text-sm text-success">Account @{created} created and pending verification.</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={btn.outline} disabled={pending} onClick={onClose}>{created ? "Done" : "Cancel"}</button>
          <button type="submit" className={btn.primary} disabled={pending}>
            {pending ? "Creating…" : "Create driver account"}
          </button>
        </div>
      </form>
    </AdminDialog>
  );
}
