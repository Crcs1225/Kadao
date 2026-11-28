import { Suspense } from "react";

import { AppHandoff } from "@/components/app-handoff";

export default function ValidateEmailPage() {
  return (
    <Suspense>
      <AppHandoff appPath="validate-email" title="Confirm your email" body="Tap the button to finish creating your account in the app." />
    </Suspense>
  );
}
