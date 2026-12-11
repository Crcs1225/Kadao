import { useSubmit } from "@kadao/ui/use-submit";

import { errorText } from "@/lib/errors";

/** Pending and error state for a panel's actions (the shared useSubmit, with the website's error wording). */
export function useAction() {
  const { error, pending, run } = useSubmit(errorText);
  return { error, pending, run: (fn: () => Promise<unknown>) => run("action", fn) };
}
