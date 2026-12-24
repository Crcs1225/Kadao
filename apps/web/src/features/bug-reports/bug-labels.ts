import type { BugSeverity, BugStatus } from "@kadao/core";

import type { Tone } from "@/components/ui/console-ui";

export const BUG_STATUS_TONE: Record<BugStatus, Tone> = { new: "warning", checking: "primary", fixed: "success", wont_fix: "neutral" };
export const BUG_SEVERITY_TONE: Record<BugSeverity, Tone> = { blocked: "danger", annoying: "warning", small: "neutral" };
