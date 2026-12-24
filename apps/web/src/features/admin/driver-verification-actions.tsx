"use client";


import { api } from "@kadao/backend/api";
import type { Id } from "@kadao/backend/dataModel";
import { useMutation } from "convex/react";
import { Check, Eye, X } from "lucide-react";
import { useRef } from "react";

import { useConfirm } from "@/components/ui/confirm-dialog";
import { Alert } from "@/components/ui/console-ui";

import { rejectDriver } from "./drivers-panel";
import { useAction } from "./use-action";
import { Button } from "@/components/ui/button";
import { Modal, type ModalHandle } from "@/components/ui/modal";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Driver = {
  _id: Id<"drivers">;
  name: string;
  username: string;
  licenseNo: string;
  registrationNo?: string | null;
  plate: string;
  hasSmartphone: boolean;
};

const iconButton = "shrink-0 rounded-lg";

export function DriverVerificationActions({ driver }: { driver: Driver }) {
  const dialog = useRef<ModalHandle>(null);
  const setStatus = useMutation(api.adminDrivers.setDriverStatus);
  const { error, pending, run } = useAction();
  const confirm = useConfirm();
  const name = driver.name || driver.username;

  return (
    <>
      <div className="flex items-center justify-center gap-1">
        <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon-sm" className={`${iconButton} text-primary hover:bg-primary-soft`} aria-label={`Review ${name}`} onClick={() => dialog.current?.showModal()}><Eye size={16} aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Review driver</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon-sm" className={`${iconButton} text-success hover:bg-success-soft`} aria-label={`Approve ${name}`} disabled={pending} onClick={() => void run(() => setStatus({ driverId: driver._id, status: "approved" }))}><Check size={16} aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Approve driver</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild><Button type="button" variant="ghost" size="icon-sm" className={`${iconButton} text-danger hover:bg-danger-soft`} aria-label={`Reject ${name}`} disabled={pending} onClick={async () => { if (await confirm(rejectDriver(name))) void run(() => setStatus({ driverId: driver._id, status: "rejected" })); }}><X size={16} aria-hidden="true" /></Button></TooltipTrigger><TooltipContent>Reject driver</TooltipContent></Tooltip>
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <Modal title={`Verification details for ${name}`} ref={dialog} className="max-w-[26rem]">
        <h3 className="text-lg font-bold">{name}</h3>
        <dl className="my-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted">Account</dt><dd>{driver.username || "—"}</dd>
          <dt className="text-muted">License</dt><dd>{driver.licenseNo || "—"}</dd>
          <dt className="text-muted">OR/CR</dt><dd>{driver.registrationNo || "—"}</dd>
          <dt className="text-muted">Plate</dt><dd>{driver.plate || "—"}</dd>
          <dt className="text-muted">Smartphone</dt><dd>{driver.hasSmartphone ? "Yes" : "No"}</dd>
        </dl>
        <div className="flex justify-end"><Button type="button" variant="outline" onClick={() => dialog.current?.close()}>Close</Button></div>
      </Modal>
    </>
  );
}
