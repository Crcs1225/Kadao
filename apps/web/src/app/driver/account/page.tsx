import { AccountSettings } from "@/features/auth/account-settings";
import { DriverFeeShareCard } from "@/features/driver/driver-fee-share-card";

export default function Page() {
  return (
    <>
      <DriverFeeShareCard />
      <AccountSettings />
    </>
  );
}
