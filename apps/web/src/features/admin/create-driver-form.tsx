"use client";

import { api } from "@kadao/backend/api";
import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/console-ui";

import { AdminDialog } from "./admin-dialog";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";

export function CreateDriverForm() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" aria-haspopup="dialog" onClick={() => setOpen(true)}>Add driver account</Button>
      {open ? <DriverAccountDialog onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function DriverAccountDialog({ onClose }: { onClose: () => void }) {
  const create = useMutation(api.adminDrivers.createDriverAccount);
  const { error, pending, run } = useAction();
  const [vehicle, setVehicle] = useState<"tricycle" | "boat">("tricycle");
  const boat = vehicle === "boat";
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
      vehicle,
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
            <Input name="name" maxLength={80} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Username
            <Input name="username" pattern="[A-Za-z0-9_]{3,32}" required />
            <span className="text-xs font-normal text-muted">3–32 letters, numbers, or underscores.</span>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {boat ? "Boat operator's license or permit number" : <>Driver&apos;s license number</>}
            <Input name="licenseNo" maxLength={20} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {boat ? "Boat registration number" : "OR/CR number"}
            <Input name="registrationNo" maxLength={30} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            {boat ? "Boat name or number" : "Plate number"}
            <Input name="plate" maxLength={20} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Vehicle
            <Select name="vehicle" value={vehicle} onValueChange={(v) => setVehicle(v === "boat" ? "boat" : "tricycle")}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
              <SelectItem value="tricycle">Tricycle</SelectItem>
              <SelectItem value="boat">Boat (spots and routes marked for boats)</SelectItem>
              <SelectItem value="motorbike" disabled>Motorcycle (coming soon)</SelectItem>
              <SelectItem value="car" disabled>Car (coming soon)</SelectItem>
            </SelectContent></Select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Passenger seats
            <Input name="seats" type="number" min={1} max={20} defaultValue={4} required />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Starter password
            <Input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={72} required />
            <span className="text-xs font-normal text-muted">12–72 characters.</span>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <Checkbox name="hasSmartphone" defaultChecked />
            Driver has a smartphone
          </label>
        </fieldset>
        {error ? <Alert>{error}</Alert> : null}
        {created ? <p role="status" className="text-sm text-success">Account @{created} created and pending verification.</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{created ? "Done" : "Cancel"}</Button>
          <Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create driver account"}
          </Button>
        </div>
      </form>
    </AdminDialog>
  );
}
