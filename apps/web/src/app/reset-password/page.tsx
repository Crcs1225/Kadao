import { Suspense } from "react";

import { AppHandoff } from "@/components/app-handoff";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <AppHandoff appPath="reset-password" title="Reset your password" body="Tap the button to choose a new password in the app." />
    </Suspense>
  );
}
