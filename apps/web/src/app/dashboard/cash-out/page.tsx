import { redirect } from "next/navigation";

/** Cash-out moved into the wallet page. */
export default function Page() {
  redirect("/dashboard/wallet#cash-out");
}
